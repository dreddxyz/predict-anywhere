use fill_verifier::{verify, Outcome};
use serde_json::{json, Value};

fn fixture() -> Value {
    serde_json::from_str(include_str!("../../../public/evidence/jupiter-fill.json")).unwrap()
}
fn result(f: &Value) -> Outcome {
    verify(f["order"].as_str().unwrap(), &f["history"], Some(&f["rpc"]))
}
#[test]
fn historical_partial_fill_uses_execution_signature() {
    let f = fixture();
    let event = &f["history"]["history"][1];
    let signature = event["signature"].as_str().unwrap();
    assert_ne!(f["history"]["history"][0]["signature"], signature);
    assert_eq!(
        verify(f["order"].as_str().unwrap(), &f["history"], None),
        Outcome::Fetch {
            signature: signature.into()
        }
    );
    assert_eq!(
        result(&f),
        Outcome::Verified {
            signature: signature.into(),
            status: "partially_filled".into(),
            slot: "477505083".into(),
            fee: "11869".into(),
            instruction: "FillBuyOrder2",
            event_index: 1,
            filled_contracts: Some("46.47".into()),
            order: f["order"].as_str().unwrap().into()
        }
    );
}
#[test]
fn selects_latest_fill_only() {
    let mut f = fixture();
    let mut later = f["history"]["history"][1].clone();
    later["timestamp"] = json!(1900000000);
    later["status"] = json!("filled");
    f["history"]["history"]
        .as_array_mut()
        .unwrap()
        .insert(0, later);
    assert!(matches!(result(&f),Outcome::Verified{event_index:0,status,..} if status=="filled"));
    f["history"]["history"]
        .as_array_mut()
        .unwrap()
        .retain(|e| e["eventType"] != "order_filled");
    assert_eq!(result(&f), Outcome::NoFill);
}
#[test]
fn rejects_other_order_in_instruction_even_if_present_in_static_keys() {
    let mut f = fixture();
    f["rpc"]["result"]["transaction"]["message"]["instructions"][2]["accounts"][4] = json!(3);
    assert!(matches!(result(&f), Outcome::Mismatch(_)));
}
#[test]
fn rejects_mismatched_history_signature_or_failed_transaction() {
    for (path, value) in [
        ("/history/orderPubkey", json!("different")),
        ("/rpc/result/transaction/signatures/0", json!("different")),
        ("/rpc/result/meta/err", json!({"InstructionError":[2,1]})),
    ] {
        let mut f = fixture();
        *f.pointer_mut(path).unwrap() = value;
        assert!(matches!(result(&f), Outcome::Mismatch(_)));
    }
}
#[test]
fn resolves_v0_writable_before_readonly() {
    let mut f = fixture();
    let tx = &mut f["rpc"]["result"];
    let keys = tx["transaction"]["message"]["accountKeys"]
        .as_array_mut()
        .unwrap();
    let order = std::mem::replace(&mut keys[4], json!("11111111111111111111111111111111"));
    let program = keys[8].clone();
    tx["meta"]["loadedAddresses"] = json!({"writable":[order],"readonly":[program]});
    let ix = &mut tx["transaction"]["message"]["instructions"][2];
    ix["programIdIndex"] = json!(12);
    ix["accounts"][4] = json!(11);
    assert!(matches!(result(&f), Outcome::Verified { .. }));
}
#[test]
fn unknown_or_nested_instruction_is_unsupported() {
    let mut f = fixture();
    f["rpc"]["result"]["transaction"]["message"]["instructions"][2]["data"] = json!("11111111");
    assert!(matches!(result(&f), Outcome::Unsupported(_)));
    let mut f = fixture();
    f["rpc"]["result"]["transaction"]["message"]["instructions"][2]["programIdIndex"] = json!(7);
    assert!(matches!(result(&f), Outcome::Unsupported(_)));
}
#[test]
fn requires_independent_program_event_for_same_order() {
    let mut f = fixture();
    let logs = f["rpc"]["result"]["meta"]["logMessages"]
        .as_array_mut()
        .unwrap();
    let event = logs.remove(
        logs.iter()
            .position(|v| v.as_str().unwrap().starts_with("Program data: eHxt"))
            .unwrap(),
    );
    // A nested token invocation emitting the same payload cannot attest Jupiter's account.
    logs.insert(7, event);
    assert!(matches!(result(&f), Outcome::Unsupported(_)));
}
#[test]
fn rejects_invalid_numbers_and_preserves_large_lamport_values() {
    for (path, val) in [
        ("/rpc/result/slot", json!(-1)),
        ("/rpc/result/meta/fee", json!(0.1)),
        ("/history/history/1/timestamp", json!("1")),
        (
            "/rpc/result/transaction/message/instructions/2/accounts/4",
            json!(260),
        ),
    ] {
        let mut f = fixture();
        *f.pointer_mut(path).unwrap() = val;
        assert!(matches!(result(&f), Outcome::Invalid(_)));
    }
    let mut f = fixture();
    f["rpc"]["result"]["meta"]["fee"] = json!(u64::MAX);
    assert!(matches!(result(&f),Outcome::Verified{fee,..} if fee==u64::MAX.to_string()));
}

#[test]
fn rejects_another_emitted_order_and_skips_missing_rpc_evidence() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let mut f = fixture();
    let logs = f["rpc"]["result"]["meta"]["logMessages"]
        .as_array_mut()
        .unwrap();
    let event = logs
        .iter_mut()
        .find(|line| line.as_str().unwrap().starts_with("Program data: eHxt"))
        .unwrap();
    let mut bytes = STANDARD
        .decode(
            event
                .as_str()
                .unwrap()
                .strip_prefix("Program data: ")
                .unwrap(),
        )
        .unwrap();
    bytes[8..40].fill(42);
    *event = json!(format!("Program data: {}", STANDARD.encode(bytes)));
    assert!(matches!(result(&f), Outcome::Mismatch(_)));
    f["rpc"]["result"] = Value::Null;
    assert!(matches!(result(&f), Outcome::Unavailable(_)));
}

#[test]
fn oversized_and_negative_jupiter_contract_counts_are_invalid() {
    for number in ["18446744073709551616", "-1", "1.5"] {
        let mut f = fixture();
        f["history"]["history"][1]["fillInfo"]["filledContractsMicro"] = json!(number);
        assert!(matches!(result(&f), Outcome::Invalid(_)));
    }
}
