#!/usr/bin/env node
// elno — post directly to the Elno program on Solana, with your own key.
//
// No website, no Elno server, no middleman. You register a username once on the
// Elno site (the only authority-gated step), save your key, and from then on you
// write straight to the on-chain program from your own machine. Fully self-custodial,
// fully anonymous.
//
//   node cli/elno.mjs whoami
//   node cli/elno.mjs post "hello, on-chain world"
//   node cli/elno.mjs reply <parentTxSig> "nice post"
//   node cli/elno.mjs quote <parentTxSig> "look at this"
//   node cli/elno.mjs follow <wallet>
//   node cli/elno.mjs unfollow <wallet>
//
// Config (env vars):
//   ELNO_KEY         path to your key file, or the base58 key itself (default ./elno-key.txt)
//   ELNO_RPC         Solana RPC URL (default mainnet-beta public endpoint)
//   ELNO_PROGRAM_ID  override the program id (default = Elno mainnet)

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from '@solana/web3.js'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import bs58 from 'bs58'

const PROGRAM = new PublicKey(process.env.ELNO_PROGRAM_ID || 'EzkXptxPSfDUUsbHwfSkF7Buvca1RVPGohCPAVFeUHcX')
const RPC = process.env.ELNO_RPC || 'https://api.mainnet-beta.solana.com'
const KEY_PATH = process.env.ELNO_KEY || './elno-key.txt'
const SYS = SystemProgram.programId

// --- encoding helpers (Anchor: discriminator = sha256("global:"+name)[:8]) ---
const disc = (name) => createHash('sha256').update('global:' + name).digest().subarray(0, 8)
const encStr = (s) => {
  const b = Buffer.from(s, 'utf8')
  const len = Buffer.alloc(4)
  len.writeUInt32LE(b.length)
  return Buffer.concat([len, b])
}
const acc = (pubkey, isSigner, isWritable) => ({ pubkey, isSigner, isWritable })

// Readable JSON packet: the body is visible on any explorer, with room for type/media later.
const packet = (text) => `osocial:v0:json:${JSON.stringify({ v: 0, type: 'post', t: text, m: [] })}`

const profilePda = (user) => PublicKey.findProgramAddressSync([Buffer.from('profile'), user.toBuffer()], PROGRAM)[0]

function loadKeypair(pathOrKey) {
  let raw = pathOrKey
  try {
    raw = readFileSync(pathOrKey, 'utf8').trim()
  } catch {
    /* not a file — treat the value itself as the key */
  }
  if (raw.startsWith('[')) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)))
  return Keypair.fromSecretKey(bs58.decode(raw))
}

const HELP = `elno — post directly to the Elno program on Solana, with your own key.

  node cli/elno.mjs whoami
  node cli/elno.mjs post "your text"
  node cli/elno.mjs reply <parentTxSig> "your reply"
  node cli/elno.mjs quote <parentTxSig> "your comment"
  node cli/elno.mjs follow <wallet>
  node cli/elno.mjs unfollow <wallet>
  node cli/elno.mjs feed                 (read the timeline — set ELNO_RPC to your own Helius)

Env: ELNO_KEY (key file or base58, default ./elno-key.txt) · ELNO_RPC · ELNO_PROGRAM_ID
Posting needs no Helius (one light tx on the default RPC). Reading the feed is heavy —
point ELNO_RPC at your OWN Helius endpoint so you read on your dime, not anyone else's.

Register a username once on the Elno site, save the key it gives you, then post from here.
No site or server is involved in posting — only you and the chain.`

async function main() {
  const [cmd, ...args] = process.argv.slice(2)
  if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') {
    console.log(HELP)
    return
  }

  // Read the timeline directly off-chain — no key needed, uses YOUR RPC (set ELNO_RPC to Helius).
  if (cmd === 'feed') {
    const c = new Connection(RPC, 'confirmed')
    const KIND = { [disc('elnopost').toString('hex')]: 'post', [disc('elnoquote').toString('hex')]: 'quote', [disc('elnoreply').toString('hex')]: 'reply' }
    const sigs = await c.getSignaturesForAddress(PROGRAM, { limit: 40 })
    const handles = new Map()
    const rows = []
    for (const s of sigs) {
      if (s.err) continue
      const tx = await c.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 })
      for (const ix of tx?.transaction?.message?.instructions || []) {
        if (ix.programId?.toBase58?.() !== PROGRAM.toBase58() || !ix.data) continue
        let d
        try { d = Buffer.from(bs58.decode(ix.data)) } catch { continue }
        const kind = KIND[d.subarray(0, 8).toString('hex')]
        if (!kind || d.length < 12) continue
        const len = d.readUInt32LE(8)
        let packet = d.subarray(12, 12 + len).toString('utf8')
        let text = packet.startsWith('osocial:v0:json:')
          ? (() => { try { return JSON.parse(packet.slice(16)).t } catch { return packet } })()
          : packet.startsWith('osocial:') ? '[encoded]' : packet
        const owner = ix.accounts?.[0]?.toBase58?.()
        if (!handles.has(owner)) {
          let h = null
          try { const pi = await c.getAccountInfo(profilePda(new PublicKey(owner))); if (pi) { const hl = pi.data.readUInt32LE(40); h = pi.data.subarray(44, 44 + hl).toString('utf8') } } catch {}
          handles.set(owner, h)
        }
        rows.push({ kind, handle: handles.get(owner) || (owner || '').slice(0, 4), text, sig: s.signature, time: s.blockTime })
      }
    }
    for (const r of rows.slice(0, 25)) {
      const t = r.time ? new Date(r.time * 1000).toISOString().slice(11, 16) : '--:--'
      console.log(`@${r.handle}${r.kind === 'quote' ? ' (quote)' : ''}  ·  ${t}\n  ${r.text}\n  ${r.sig.slice(0, 14)}…\n`)
    }
    if (!rows.length) console.log('(no posts yet — be the first)')
    return
  }

  const conn = new Connection(RPC, 'confirmed')
  const kp = loadKeypair(KEY_PATH)
  const me = kp.publicKey
  const prof = profilePda(me)

  if (cmd === 'whoami') {
    const info = await conn.getAccountInfo(prof)
    console.log('wallet :', me.toBase58())
    console.log('profile:', prof.toBase58(), info ? '✓ registered' : '✗ not registered — claim a username on the Elno site first')
    return
  }

  let ix
  if (cmd === 'post' || cmd === 'reply' || cmd === 'quote') {
    const info = await conn.getAccountInfo(prof)
    if (!info) throw new Error('No profile for this key. Claim a username once on the Elno site, then use that key here.')

    if (cmd === 'post') {
      const text = args.join(' ')
      if (!text) throw new Error('usage: post "your text"')
      ix = new TransactionInstruction({
        programId: PROGRAM,
        keys: [acc(me, true, true), acc(prof, false, true)],
        data: Buffer.concat([disc('elnopost'), encStr(packet(text))]),
      })
    } else {
      const [parent, ...rest] = args
      const text = rest.join(' ')
      if (!parent || !text) throw new Error(`usage: ${cmd} <parentTxSig> "your text"`)
      ix = new TransactionInstruction({
        programId: PROGRAM,
        keys: [acc(me, true, true), acc(prof, false, true)],
        data: Buffer.concat([disc(cmd === 'reply' ? 'elnoreply' : 'elnoquote'), encStr(packet(text)), encStr(parent)]),
      })
    }
  } else if (cmd === 'follow' || cmd === 'unfollow') {
    if (!args[0]) throw new Error(`usage: ${cmd} <wallet>`)
    const target = new PublicKey(args[0])
    // Event-only follow: accounts are [user, profile] (no follow PDA, no rent ≈ 5000 lamports).
    ix = new TransactionInstruction({
      programId: PROGRAM,
      keys: [acc(me, true, true), acc(profilePda(me), false, true)],
      data: Buffer.concat([disc(cmd === 'follow' ? 'elnofollow' : 'elnounfollow'), target.toBuffer()]),
    })
  } else {
    console.log(HELP)
    return
  }

  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(ix), [kp], { commitment: 'confirmed' })
  console.log('✓ on-chain:', sig)
  console.log('  https://solscan.io/tx/' + sig)
}

main().catch((e) => {
  console.error('✗', e.message)
  process.exit(1)
})
