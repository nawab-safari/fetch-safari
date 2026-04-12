import fetch from 'node-fetch';

async function testInvidious() {
  try {
    const videoId = 'jNQXAC9IVRw';
    const instances = [
      'https://invidious.nerdvpn.de',
      'https://invidious.slipfox.xyz',
      'https://inv.tux.pizza',
      'https://invidious.protokolla.fi'
    ];

    for (const instance of instances) {
      console.log(`Testing ${instance}...`);
      try {
        const res = await fetch(`${instance}/api/v1/videos/${videoId}`);
        if (res.ok) {
          const data = await res.json();
          console.log('Success! Found formats:', data.formatStreams.length);
          console.log('Sample stream URL:', data.formatStreams[0].url.substring(0, 100) + '...');
          return;
        } else {
          console.log(`Failed with status ${res.status}`);
        }
      } catch (e) {
        console.error(`Error with ${instance}:`, e.message);
      }
    }
  } catch (e) {
    console.error(e);
  }
}

testInvidious();
