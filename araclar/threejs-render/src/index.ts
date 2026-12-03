import {uygulama} from './app.js';
const app=uygulama();
await app.listen({port:8000,host:'0.0.0.0'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>void app.close());
