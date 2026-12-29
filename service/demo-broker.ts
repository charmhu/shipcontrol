import { Aedes } from 'aedes';
import { createServer, type Socket } from 'node:net';
import { timingSafeEqual } from 'node:crypto';

export const deviceIdPattern = /^(T10|R4)-[0-9A-F]{6}$/;

function equalSecret(actual: Buffer | undefined, expected: string): boolean {
  const wanted = Buffer.from(expected);
  return !!actual && actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export async function startDemoBroker(options: {
  port?: number; hubPassword: string; screenPassword: string;
}) {
  if (options.hubPassword.length < 16 || options.screenPassword.length < 16) {
    throw new Error('Demo broker passwords must have at least 16 characters');
  }
  const identities = new WeakMap<object, string>();
  const broker = await Aedes.createBroker({
    authenticate(client, username, password, done) {
      const hub = username === 'hub' && client.id.startsWith('hub-') && equalSecret(password, options.hubPassword);
      const screen = !!username && username === client.id && deviceIdPattern.test(username) &&
        equalSecret(password, options.screenPassword);
      if (hub || screen) identities.set(client, username!);
      done(null, hub || screen);
    },
    authorizePublish(client, packet, done) {
      if (!client || identities.get(client) === 'hub') return done(null);
      const identity = identities.get(client);
      const allowed = identity && ['config', 'status', 'cmd'].some(suffix => packet.topic === `screen/${identity}/${suffix}`);
      done(allowed && !(packet.topic.endsWith('/cmd') && packet.retain) ? null : new Error('Publish denied'));
    },
    authorizeSubscribe(client, subscription, done) {
      if (identities.get(client) === 'hub') return done(null, subscription);
      const identity = identities.get(client);
      const allowed = ['ship/state', 'ship/serial', 'ship/lang', 'ship/theme', 'system/state',
        'ship/quality', 'hub/mode', 'screen/+/config', `screen/${identity}/identify`,
        `screen/${identity}/display`].includes(subscription.topic);
      done(null, allowed ? subscription : null);
    },
  });
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    broker.handle(socket);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing broker address');
  return {
    url: `mqtt://127.0.0.1:${address.port}`,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>(resolve => broker.close(resolve));
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}