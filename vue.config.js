const { defineConfig } = require('@vue/cli-service')
module.exports = defineConfig({
  transpileDependencies: [],
  productionSourceMap: false,
  devServer: {
    setupMiddlewares (middlewares, devServer) {
      devServer.app.post('/api/ask', async (req, res) => {
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        try {
          const { default: handler } = await import('./api/ask.js')
          const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
          await handler({
            method: req.method,
            headers: req.headers,
            socket: req.socket,
            body
          }, {
            setHeader: (k, v) => res.setHeader(k, v),
            status (code) { res.status(code); return this },
            json (data) { res.json(data) }
          })
        } catch {
          if (!res.headersSent) res.status(502).json({ error: 'AI sementara tidak bisa' })
        }
      })
      return middlewares
    }
  }
})
