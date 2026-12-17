import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { createServer as viteServer } from 'vite'
import { findProduct, limit } from './catalogue.js'

const receipts = new Map()
const server = createServer(async (req,res) => {
  if (req.url !== '/api/test-order') return vite.middlewares(req,res)
  res.setHeader('Content-Type','application/json')
  try {
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') throw Error()
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 8192) throw Error()
    }
    const {items, key} = JSON.parse(body)
    if (!/^[a-f0-9-]{36}$/.test(key) || !Array.isArray(items) || !items.length) throw Error()
    const seen = new Set()
    let count = 0
    for (const {id,qty} of items) {
      if (findProduct(id)?.demo !== true || seen.has(id)) throw Error()
      if (!Number.isInteger(qty) || qty < 1 || qty > limit) throw Error()
      seen.add(id)
      count += qty
    }
    const previous = receipts.get(key)
    if (previous && previous.body !== body) throw Error()
    const receipt = previous?.receipt ?? {
      reference:'TEST-' + randomUUID().slice(0,8).toUpperCase(),
      count, payment:'Simulated', fulfilment:'No dispatch'
    }
    receipts.set(key,{body,receipt})
    res.end(JSON.stringify(receipt))
  } catch {
    res.writeHead(400).end('{}')
  }
})
const vite = await viteServer({ server:{middlewareMode:true, hmr:{server}} })
server.listen(5186,'127.0.0.1',()=>console.log('http://127.0.0.1:5186'))

