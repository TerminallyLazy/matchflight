# Notices and provenance

The TxLINE interface in this project was implemented against TxODDS's public OpenAPI 3.1 document (API version 1.5.2 when inspected on 2026-07-10), public documentation, and public TypeScript examples:

- <https://txline.txodds.com/docs/docs.yaml>
- <https://txline.txodds.com/documentation/quickstart>
- <https://github.com/txodds/tx-on-chain/tree/main/examples/devnet>

No live TxLINE event archive, API credential, wallet secret, or private fixture is distributed with this project. All committed event fixtures are synthetic.

The local Polymarket Gamma metadata adapter was implemented against the official public market-list documentation at <https://docs.polymarket.com/api-reference/markets/list-markets>. Its committed response fixture is synthetic and schema-shaped; no live market payload is redistributed. Kalshi network access remains disabled behind `LICENSE_NOT_AUTHORIZED`, with synthetic fixtures only.

The evidence-first safety boundary and deterministic artifact approach were informed by Sentinel Recovery at source commit `6bd525dec59aeb5f26e87ec325be19784baf1263`. MatchFlight's contest-specific stream state machine, correction lineage, client, fixtures, and interface are new work created for this project; no Sentinel Recovery source file was copied into this repository.
