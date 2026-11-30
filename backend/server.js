import app from './app.js'
import { config } from './config/env.js'

const server = app.listen(config.port, () => {
  console.log(`VoteLens API listening on http://localhost:${config.port}`)
})

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Stop the process using it or set PORT to an available port in backend/.env.`)
  } else {
    console.error('VoteLens API failed to start', error.message)
  }
  process.exitCode = 1
})

function shutdown(signal) {
  console.log(`${signal} received; closing VoteLens API`)
  server.close((error) => {
    if (error) {
      console.error('Failed to close server cleanly', error)
      process.exitCode = 1
    }
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
