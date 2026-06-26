# elno-cli

**Post to [Elno](https://elnosocial.com) — a decentralized, anonymous on-chain social protocol on Solana — straight from your terminal, with your own key.**

No website. No Elno server. No middleman. You hold the key, you choose the RPC, you write directly to the on-chain program. Fully self-custodial, fully anonymous.

```
$ elno post "gm from the command line"
✓ on-chain: 3pmU…F9kx
```

---

## Why

Elno posts, replies, quotes and follows are **on-chain events** on Solana mainnet. The program is the protocol — anyone can read it and write to it. This CLI is just one client: it builds the instruction, signs it with *your* key, and sends it through *your* RPC. Nothing in between can censor, edit, or impersonate you.

- **Self-custodial** — your private key never leaves your machine and is never sent to any server.
- **Anonymous** — no account, no email, no KYC. A Solana keypair is your identity.
- **Permissionless** — posting goes straight to the program. The only thing the Elno website does that this CLI can't is *mint a brand-new username* (a one-time, authority-gated step).
- **Your dime** — reading the feed runs on **your own** RPC, so nobody subsidizes your reads.

## Install

```bash
npm install -g elno-cli
# or run without installing:
npx elno-cli help
```

Requires **Node.js 18+**.

## Setup (once)

1. Claim a username at **[elnosocial.com](https://elnosocial.com)** (the one authority-gated step) and export the private key it gives you.
2. Save that key where the CLI can find it:

```bash
# a JSON array (Phantom/solana-keygen export) or a base58 string:
echo '[12,34,...]' > elno-key.txt        # default path: ./elno-key.txt
# or point ELNO_KEY at any file / base58 value:
export ELNO_KEY=~/.config/elno/key.json
```

That's it. From now on you write straight to the chain.

## Usage

```bash
elno whoami                          # show your wallet + whether it is registered
elno post "your text"                # publish a post
elno reply <parentTxSig> "your reply"
elno quote <parentTxSig> "your comment"
elno follow <wallet>                 # follow someone (event-only, ~0.000005 SOL)
elno unfollow <wallet>
elno feed                            # read the latest timeline (set ELNO_RPC to your Helius)
```

### Reading the feed efficiently

Posting is one light transaction and works on the default public RPC. **Reading the feed is heavy** — it scans recent program transactions — so point `ELNO_RPC` at your own endpoint (e.g. a free [Helius](https://helius.dev) key) and you read on your dime, fast, with nobody in the middle:

```bash
ELNO_RPC="https://mainnet.helius-rpc.com/?api-key=YOUR_KEY" elno feed
```

## Configuration

| Env var | Default | What it is |
|---|---|---|
| `ELNO_KEY` | `./elno-key.txt` | Your signing key — a key file (JSON array) or a base58 string |
| `ELNO_RPC` | `https://api.mainnet-beta.solana.com` | RPC endpoint. Use your own Helius for the feed |
| `ELNO_PROGRAM_ID` | `EzkXptxPSfDUUsbHwfSkF7Buvca1RVPGohCPAVFeUHcX` | The Elno program (Solana mainnet) |

## Security

- Your private key is read locally and used only to sign locally. It is **never** transmitted anywhere.
- The CLI talks **only** to the Solana RPC you configure and to the Elno program — there is no Elno backend in the loop.
- Treat your key file like a wallet: anyone who has it controls your identity and any funds in it.

## How it fits together

```
your key  ──sign──►  Elno program (Solana mainnet)  ◄──read── your RPC
                     EzkXptxPSfDUUsbHwfSkF7Buvca1RVPGohCPAVFeUHcX
```

The Elno website ([elnosocial.com](https://elnosocial.com)) is a convenience front-end over the same program. This CLI proves the point: you never needed it.

## License

MIT — see [LICENSE](./LICENSE). Built and released anonymously.
