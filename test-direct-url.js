import ytdl from '@distube/ytdl-core';
import fetch from 'node-fetch';

async function testDirectUrl() {
  try {
    const info = await ytdl.getInfo('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    const format = ytdl.chooseFormat(info.formats, { quality: 'highest' });
    console.log('Direct URL:', format.url);
    
    // Test if we can fetch it
    const res = await fetch(format.url, { method: 'HEAD' });
    console.log('Status:', res.status);
  } catch (e) {
    console.error('Error:', e.message);
  }
}

testDirectUrl();
