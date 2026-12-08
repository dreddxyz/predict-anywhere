use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use serde_json::Value;

#[cfg(target_arch = "wasm32")]
mod wasm;

const PROGRAM: &str = "3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp";
const ORDER_FILLED: [u8; 8] = [120, 124, 109, 66, 249, 116, 174, 30];
const BUY_V2: [u8; 8] = [133, 11, 94, 28, 9, 111, 229, 209];
const BUY: [u8; 8] = [179, 201, 221, 22, 91, 16, 208, 4];
const SELL: [u8; 8] = [251, 169, 25, 71, 13, 120, 20, 126];

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "kind", content = "detail")]
pub enum Outcome {
    NoFill,
    Fetch {
        signature: String,
    },
    Verified {
        signature: String,
        status: String,
        slot: String,
        fee: String,
        instruction: &'static str,
        event_index: usize,
        filled_contracts: Option<String>,
        order: String,
    },
    Mismatch(&'static str),
    Unsupported(&'static str),
    Unavailable(&'static str),
    Invalid(&'static str),
}

fn array<'a>(v: &'a Value, field: &str) -> Result<&'a Vec<Value>, Outcome> {
    v[field].as_array().ok_or(Outcome::Invalid(
        "Missing or malformed array in source data.",
    ))
}
fn address<const N: usize>(s: &str) -> Option<[u8; N]> {
    let mut bytes = [0; N];
    (s.len() <= N * 2 && bs58::decode(s).onto(&mut bytes[..]).ok()? == N).then_some(bytes)
}

// The newest timestamp wins. For equal timestamps retain the later provider history entry.
fn select<'a>(order: &str, history: &'a Value) -> Result<(usize, &'a Value), Outcome> {
    if address::<32>(order).is_none() {
        return Err(Outcome::Invalid("Invalid Solana order address."));
    }
    if history["orderPubkey"].as_str() != Some(order) {
        return Err(Outcome::Mismatch("Jupiter returned a different order."));
    }
    let mut latest = None;
    for (index, event) in array(history, "history")?.iter().enumerate() {
        let kind = event["eventType"]
            .as_str()
            .ok_or(Outcome::Invalid("Missing Jupiter event type."))?;
        if kind != "order_filled" {
            continue;
        }
        let timestamp = event["timestamp"]
            .as_u64()
            .ok_or(Outcome::Invalid("Invalid fill timestamp."))?;
        if latest.is_none_or(|(time, _, _)| timestamp >= time) {
            latest = Some((timestamp, index, event));
        }
    }
    latest
        .map(|(_, index, event)| (index, event))
        .ok_or(Outcome::NoFill)
}

// Accept event bytes only while this invocation owns the runtime log frame. A CPI
// can emit its own Program data. It cannot emit runtime invoke/success records.
fn emitted_order(logs: &[Value], order: &[u8; 32]) -> Result<(), Outcome> {
    let mut stack: Vec<&str> = Vec::new();
    let mut invocations = 0;
    let mut orders = Vec::new();
    for line in logs {
        let line = line
            .as_str()
            .ok_or(Outcome::Invalid("Malformed RPC program logs."))?;
        if let Some((id, level)) = line
            .strip_prefix("Program ")
            .and_then(|s| s.split_once(" invoke ["))
        {
            if level
                .strip_suffix(']')
                .and_then(|n| n.parse::<usize>().ok())
                != Some(stack.len() + 1)
            {
                return Err(Outcome::Unsupported("Incomplete invocation logs."));
            }
            if id == PROGRAM {
                invocations += 1;
            }
            stack.push(id);
        } else if let Some(id) = line
            .strip_prefix("Program ")
            .and_then(|s| s.strip_suffix(" success"))
        {
            if stack.pop() != Some(id) {
                return Err(Outcome::Unsupported("Incomplete invocation logs."));
            }
        } else if stack.as_slice() == [PROGRAM] {
            if let Some(payload) = line.strip_prefix("Program data: ") {
                let bytes = STANDARD
                    .decode(payload)
                    .map_err(|_| Outcome::Invalid("Malformed program event."))?;
                if bytes.starts_with(&ORDER_FILLED) {
                    orders.push(
                        bytes
                            .get(8..40)
                            .ok_or(Outcome::Invalid("Truncated OrderFilled event."))?
                            .to_vec(),
                    );
                }
            }
        }
    }
    if !stack.is_empty() || invocations != 1 || orders.len() != 1 {
        return Err(Outcome::Unsupported(
            "A unique top-level OrderFilled event could not be attributed.",
        ));
    }
    if orders[0] != order {
        return Err(Outcome::Mismatch(
            "The program emitted a fill for another order.",
        ));
    }
    Ok(())
}

pub fn verify(order: &str, history: &Value, rpc: Option<&Value>) -> Outcome {
    check(order, history, rpc).unwrap_or_else(|outcome| outcome)
}
fn check(order: &str, history: &Value, rpc: Option<&Value>) -> Result<Outcome, Outcome> {
    let (index, event) = select(order, history)?;
    let signature = event["signature"]
        .as_str()
        .filter(|s| address::<64>(s).is_some())
        .ok_or(Outcome::Invalid("Invalid Jupiter fill signature."))?;
    let status = match event["status"].as_str() {
        Some(s @ ("filled" | "partially_filled")) => s,
        _ => return Err(Outcome::Unsupported("Unknown Jupiter fill status.")),
    };
    let Some(rpc) = rpc else {
        return Ok(Outcome::Fetch {
            signature: signature.into(),
        });
    };
    let tx = &rpc["result"];
    if rpc.get("error").is_some_and(|e| !e.is_null()) || tx.is_null() || tx["meta"].is_null() {
        return Err(Outcome::Unavailable(
            "Finalized transaction unavailable from Solana RPC.",
        ));
    }
    if !matches!(tx["version"].as_str(), Some("legacy")) && tx["version"].as_u64() != Some(0) {
        return Err(Outcome::Unsupported("Unsupported transaction version."));
    }
    let meta = &tx["meta"];
    if meta.get("err").is_none() {
        return Err(Outcome::Invalid("Missing RPC execution status."));
    }
    if !meta["err"].is_null() {
        return Err(Outcome::Mismatch("Solana reports a failed transaction."));
    }
    let transaction = &tx["transaction"];
    if array(transaction, "signatures")?
        .first()
        .and_then(Value::as_str)
        != Some(signature)
    {
        return Err(Outcome::Mismatch(
            "The RPC transaction ID differs from the Jupiter fill signature.",
        ));
    }
    let message = &transaction["message"];
    let mut keys: Vec<&Value> = array(message, "accountKeys")?.iter().collect();
    if tx["version"].as_u64() == Some(0) {
        let loaded = &meta["loadedAddresses"];
        for field in ["writable", "readonly"] {
            keys.extend(array(loaded, field)?);
        }
    }
    if keys.len() > 256 {
        return Err(Outcome::Invalid("Too many transaction accounts."));
    }
    let resolve = |v: &Value| {
        v.as_u64()
            .and_then(|i| u8::try_from(i).ok())
            .and_then(|i| keys.get(usize::from(i)))
            .and_then(|k| k.as_str())
            .ok_or(Outcome::Invalid("Invalid compiled account index."))
    };
    let mut program_ix = Vec::new();
    for ix in array(message, "instructions")? {
        if resolve(&ix["programIdIndex"])? == PROGRAM {
            program_ix.push(ix);
        }
    }
    if program_ix.is_empty() {
        return Err(Outcome::Unsupported(
            "No supported top-level Jupiter instruction.",
        ));
    }
    if program_ix.len() != 1 {
        return Err(Outcome::Unsupported(
            "Multiple Jupiter instructions in this transaction.",
        ));
    }
    let ix = program_ix[0];
    let data = ix["data"]
        .as_str()
        .filter(|s| s.len() <= 2000)
        .and_then(|s| bs58::decode(s).into_vec().ok())
        .ok_or(Outcome::Invalid("Invalid instruction data."))?;
    // Schema evidence and the v2 runtime event binding are documented in docs/FILL_VERIFIER.md.
    let (name, position) = match data.get(..8) {
        Some(d) if d == BUY_V2 => ("FillBuyOrder2", 4),
        Some(d) if d == BUY => ("FillBuyOrder", 5),
        Some(d) if d == SELL => ("FillSellOrder", 5),
        _ => {
            return Err(Outcome::Unsupported(
                "Unrecognized Jupiter fill instruction.",
            ))
        }
    };
    let accounts = array(ix, "accounts")?;
    let role = accounts
        .get(position)
        .ok_or(Outcome::Invalid("Missing instruction order account."))?;
    if resolve(role)? != order {
        return Err(Outcome::Mismatch(
            "The fill instruction references a different order.",
        ));
    }
    emitted_order(
        array(meta, "logMessages")?,
        &address::<32>(order).ok_or(Outcome::Invalid("Invalid order."))?,
    )?;
    let slot = tx["slot"]
        .as_u64()
        .ok_or(Outcome::Invalid("Invalid RPC slot."))?;
    let fee = meta["fee"]
        .as_u64()
        .ok_or(Outcome::Invalid("Invalid RPC network fee."))?;
    let filled_contracts = event["fillInfo"]
        .get("filledContractsMicro")
        .filter(|v| !v.is_null())
        .map(|value| {
            let micros = value
                .as_str()
                .and_then(|s| s.parse::<u64>().ok())
                .ok_or(Outcome::Invalid("Invalid Jupiter filled contract count."))?;
            let amount = format!("{}.{:06}", micros / 1_000_000, micros % 1_000_000);
            Ok(amount
                .trim_end_matches('0')
                .trim_end_matches('.')
                .to_owned())
        })
        .transpose()?;
    Ok(Outcome::Verified {
        filled_contracts,
        signature: signature.into(),
        status: status.into(),
        slot: slot.to_string(),
        fee: fee.to_string(),
        instruction: name,
        event_index: index,
        order: order.into(),
    })
}
