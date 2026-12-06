#!/usr/bin/env node
// Generate a project update-signing keypair. The private key is printed once
// (base64 PKCS8) and must be stored as the FREES_UPDATE_SIGNING_KEY secret;
// only the public key belongs in the repository.
import { generateKeyPairSync } from 'node:crypto'
import { publicKeyBase64 } from './lib.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const privateDer = privateKey.export({ format: 'der', type: 'pkcs8' })
console.log(`PUBLIC_KEY=${publicKeyBase64(publicKey)}`)
console.log(`PRIVATE_KEY_BASE64=${privateDer.toString('base64')}`)
