import fetch from 'node-fetch';
import ytdl from '@distube/ytdl-core';
import { ProxyAgent } from 'undici';

async function testUndiciProxy() {
  try {
    console.log('Fetching proxy list...');
    const res = await fetch('https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt');
    const text = await res.text();
    const proxies = text.split('\n').filter(p => p.trim().length > 0);
    
    console.log(`Found ${proxies.length} proxies. Testing top 5...`);
    
    for (let i = 0; i < 5; i++) {
      const proxy = `http://${proxies[i].trim()}`;
      console.log(`Testing proxy: ${proxy}`);
      
      try {
        const agent = ytdl.createProxyAgent({ uri: proxy });
        const info = await ytdl.getInfo('https://www.youtube.com/watch?v=jNQXAC9IVRw', {
          agent
        });
        console.log('Success with proxy!', info.videoDetails.title);
        return;
      } catch (e) {
        console.error(`Proxy ${proxy} failed:`, e.message);
      }
    }
  } catch (e) {
    console.error('Error:', e.message);
  }
}

testUndiciProxy();
