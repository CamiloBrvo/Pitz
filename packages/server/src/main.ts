import { startServer } from './server.ts';

const env = process.env;
const server = await startServer({
  port: env.PORT ? Number(env.PORT) : undefined,
  host: env.HOST,
  static: env.STATIC !== '0',
});
console.log(`Pitz : serveur prêt sur ${server.url}${server.serving ? ' (jeu compris)' : ''}`);
const stop = (): void => { void server.close().then(() => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
