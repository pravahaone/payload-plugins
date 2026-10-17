import { createServer, type Server, type Socket } from 'node:net'

/** One message as the double received it: the envelope and the raw data. */
export type ReceivedMail = { data: string; from: string; to: string[] }

/**
 * The least SMTP server that satisfies Nodemailer: a greeting, EHLO answered
 * with no extensions (so the client neither upgrades to TLS nor
 * authenticates), the envelope, DATA to a lone dot, QUIT. What it exists
 * for is to prove the adapter the reader builds from the SMTP variables
 * connects, verifies and delivers, against this, not a stranger's server.
 */
export const smtpDouble = async (): Promise<{
  close: () => Promise<void>
  port: number
  received: ReceivedMail[]
}> => {
  const received: ReceivedMail[] = []
  const server: Server = createServer((socket: Socket) => {
    let from = ''
    let to: string[] = []
    let data: string[] | undefined
    socket.setEncoding('utf8')
    socket.write('220 double ESMTP\r\n')
    let buffer = ''
    socket.on('data', (chunk: string) => {
      buffer += chunk
      let end = buffer.indexOf('\r\n')
      while (end !== -1) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (data) {
          if (line === '.') {
            received.push({ data: data.join('\r\n'), from, to })
            data = undefined
            socket.write('250 OK queued\r\n')
          } else {
            data.push(line.startsWith('..') ? line.slice(1) : line)
          }
        } else {
          const verb = line.split(' ')[0]!.toUpperCase()
          if (verb === 'EHLO' || verb === 'HELO') {
            socket.write('250 double\r\n')
          } else if (verb === 'MAIL') {
            from = line.replace(/^MAIL FROM:\s*/i, '')
            to = []
            socket.write('250 OK\r\n')
          } else if (verb === 'RCPT') {
            to.push(line.replace(/^RCPT TO:\s*/i, ''))
            socket.write('250 OK\r\n')
          } else if (verb === 'DATA') {
            data = []
            socket.write('354 End data with <CR><LF>.<CR><LF>\r\n')
          } else if (verb === 'QUIT') {
            socket.end('221 Bye\r\n')
          } else if (verb === 'RSET' || verb === 'NOOP') {
            socket.write('250 OK\r\n')
          } else {
            socket.write('502 Not implemented\r\n')
          }
        }
        end = buffer.indexOf('\r\n')
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return {
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
    port,
    received,
  }
}
