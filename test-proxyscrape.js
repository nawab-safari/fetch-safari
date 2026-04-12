import fetch from 'node-fetch';
import ytdl from '@distube/ytdl-core';

async function testProxyScrape() {
  try {
    console.log('Fetching proxy list...');
    const res = await fetch('https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=5000&country=all&ssl=all&anonymity=all');
    const text = await res.text();
    const proxies = text.split('\r\n').filter(p => p.trim().length > 0);
    
    console.log(`Found ${proxies.length} proxies. Testing top 10...`);
    
    for (let i = 0; i < 10; i++) {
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

testProxyScrape();
