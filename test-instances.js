import fetch from 'node-fetch';

async function testCobaltInstances() {
  const instances = [
    'https://co.wuk.sh/api/json',
    'https://cobalt.qewertyy.dev/api/json',
    'https://api.cobalt.tools/api/json',
    'https://cobalt.wuk.sh/api/json'
  ];

  for (const url of instances) {
    try {
      console.log('Testing:', url);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw'
        })
      });
      const data = await res.text();
      console.log('Status:', res.status);
      console.log('Response:', data.substring(0, 200));
    } catch (e) {
      console.error('Error:', e.message);
    }
  }
}

testCobaltInstances();
