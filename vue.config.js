const { defineConfig } = require('@vue/cli-service')
module.exports = defineConfig({
  transpileDependencies: [],
  productionSourceMap: false,
  configureWebpack: {
    optimization: {
      runtimeChunk: 'single'
    }
  },
  devServer: {
    setupMiddlewares (middlewares, devServer) {
      const mount = (route, load) => {
        devServer.app.all(route, async (req, res) => {
          const chunks = []
          for await (const chunk of req) chunks.push(chunk)
          try {
            const { default: handler } = await load()
            const raw = Buffer.concat(chunks).toString()
            await handler({
              method: req.method,
              headers: req.headers,
              query: req.query,
              socket: req.socket,
              body: raw || undefined
            }, {
              setHeader: (k, v) => res.setHeader(k, v),
              status (code) { res.status(code); return this },
              json (data) { res.json(data) }
            })
          } catch (e) {
            console.error(route, e)
            if (!res.headersSent) res.status(502).json({ error: 'API error' })
          }
        })
      }
      mount('/api/ask', () => import('./api/ask.js'))
      mount('/api/review', () => import('./api/review.js'))
      mount('/api/contributions', () => import('./api/contributions.js'))
      return middlewares
    }
  }
})
