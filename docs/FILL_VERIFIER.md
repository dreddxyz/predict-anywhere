# Verify a Jupiter fill on Solana

The receipt's order account is the lookup key. The creation, submission, fill and close can each have a different signature. Rust selects the newest `order_filled` event by timestamp (later history entry breaks ties). It compares the order account, the event's signature and the finalized transaction ID (the first signature). Jupiter supplies the fill status. The RPC supplies transaction success, slot, and the total transaction network fee in lamports.

## Supported instruction evidence

The mainnet program is `3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp`. Its program-owned Anchor IDL account is `3rFCKtvgmZeyy27Gj3azhbndZwXyuKqBYh1ogerUUmw8`. The IDL defines order as account 5 (zero-based) for `fill_buy_order` and `fill_sell_order`. It also defines the first field of the emitted `OrderFilled` event as the order public key, immediately after discriminator `787c6d42f974ae1e`. Read the IDL as finalized account data, remove its 44-byte header and inflate the declared payload. [Mainnet IDL account](https://explorer.solana.com/address/3rFCKtvgmZeyy27Gj3azhbndZwXyuKqBYh1ogerUUmw8)

The published IDL predates `fill_buy_order2`. For this variant we support the layout attested by the recorded finalized invocation. Its eight discriminator bytes are `850b5e1c096fe5d1` (Anchor hash of `global:fill_buy_order2`). In instruction 2, the fifth instruction account (index 4) and the IDL-defined order field of the program's own `OrderFilled` event both resolve to `DPNEds3S9juVWpSSvZ31ykqksJebQ7ZxhYRdG9EHiKtw`. The verifier requires **both** bindings for every transaction, including live receipts. It rejects a role mismatch even if the order is elsewhere in the message. An unknown layout, absent event, nested Jupiter call, or ambiguous attribution cannot verify. [Recorded source data](../public/evidence/jupiter-fill.json) · [Finalized transaction](https://explorer.solana.com/tx/J3aSPA2aojQpXJy4nagLizEP7qSKxtMihWrNMgw9yd3mAZv38WSR8ow12Niqhaf6fPws53FcPhTY8RHhfTYMXJm)

The verifier resolves compiled indices against static keys followed by writable and readonly lookup keys. It accepts a single top-level prediction instruction and requires the order event to originate from that program's own invocation frame. It accepts legacy and version-0 messages. Sell v2, CPI fills, multiple program invocations and future variants remain unsupported until their layouts and attribution are established.

## Trust boundary

The browser reads Jupiter history and sends a finalized `getTransaction` request with JSON encoding and `maxSupportedTransactionVersion: 0` to the configured Solana mainnet RPC. This checks consistency between those two sources. RPC finality and transaction metadata are trusted provider statements. The verifier does not operate a validator, check consensus proofs, submit transactions, or establish that a specific wallet owns the example. Recorded evidence retains its capture timestamp. No connection to a wallet is needed.
