import { createConnection, type Socket } from 'node:net';

type MailpitMessage = { to: string; from: string; subject: string; text: string };

// Deterministic, process-local failure injection for the retry acceptance test.
// It can only run through the non-production loopback Mailpit adapter.
const failedRetryProbes = new Set<string>();

function assertLoopbackHost(host: string) {
  const normalized = host.trim().toLowerCase();
  if (!['127.0.0.1', 'localhost', '::1'].includes(normalized)) {
    throw new Error('Mailpit test transport only permits a loopback SMTP host.');
  }
}

function mailbox(value: string) {
  if (/[\r\n]/.test(value)) throw new Error('Invalid SMTP address.');
  const match = value.match(/<([^<>]+)>/);
  const address = (match?.[1] ?? value).trim();
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(address)) throw new Error('Invalid SMTP address.');
  return address;
}

function replyReader(socket: Socket) {
  const iterator = socket[Symbol.asyncIterator]();
  let buffer = '';
  return async () => {
    const lines: string[] = [];
    while (true) {
      const end = buffer.indexOf('\r\n');
      if (end < 0) {
        const next = await iterator.next();
        if (next.done) throw new Error('Mailpit closed the SMTP connection unexpectedly.');
        buffer += Buffer.from(next.value).toString('utf8');
        continue;
      }
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      lines.push(line);
      if (/^\d{3} /.test(line)) {
        const code = Number(line.slice(0, 3));
        if (code >= 400) throw new Error(`Mailpit SMTP rejected a command (${code}).`);
        return code;
      }
    }
  };
}

async function command(socket: Socket, readReply: () => Promise<number>, value: string, expected: number) {
  socket.write(`${value}\r\n`);
  const code = await readReply();
  if (code !== expected) throw new Error(`Unexpected Mailpit SMTP response (${code}).`);
}

export async function sendMailpitTestEmail(message: MailpitMessage) {
  if (message.subject.startsWith('E2E-RETRY-ONCE:') && !failedRetryProbes.has(message.subject)) {
    failedRetryProbes.add(message.subject);
    throw new Error('Intentional one-time Mailpit test transport failure.');
  }
  const host = process.env.MAILPIT_SMTP_HOST ?? '127.0.0.1';
  assertLoopbackHost(host);
  const port = Number(process.env.MAILPIT_SMTP_PORT ?? '1025');
  if (!Number.isInteger(port) || port !== 1025) throw new Error('Mailpit test transport only permits SMTP port 1025.');

  const to = mailbox(message.to);
  const from = mailbox(message.from);
  const subject = `=?UTF-8?B?${Buffer.from(message.subject, 'utf8').toString('base64')}?=`;
  const text = message.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    .split('\n').map(line => line.startsWith('.') ? `.${line}` : line).join('\r\n');

  const socket = createConnection({ host, port });
  socket.setTimeout(8_000, () => socket.destroy(new Error('Mailpit SMTP connection timed out.')));
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('error', reject);
    });
    const readReply = replyReader(socket);
    if (await readReply() !== 220) throw new Error('Mailpit SMTP server did not greet the test client.');
    await command(socket, readReply, 'EHLO lilland-test.local', 250);
    await command(socket, readReply, `MAIL FROM:<${from}>`, 250);
    await command(socket, readReply, `RCPT TO:<${to}>`, 250);
    await command(socket, readReply, 'DATA', 354);
    socket.write([
      `From: ${message.from}`,
      `To: ${message.to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      text,
      '.',
      '',
    ].join('\r\n'));
    const acceptedCode = await readReply();
    if (acceptedCode !== 250) throw new Error(`Mailpit did not accept the message (${acceptedCode}).`);
    // Read the DATA acceptance response before closing the SMTP connection.
    return { accepted: true as const };
  } finally {
    socket.end();
  }
}
