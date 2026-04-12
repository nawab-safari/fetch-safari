import fetch from 'node-fetch';

async function testApi() {
  try {
    const res = await fetch('https://api.siputzx.my.id/api/d/ytmp4?url=https://www.youtube.com/watch?v=jNQXAC9IVRw');
    const data = await res.json();
    console.log('Siputzx:', data);
  } catch (e) {
    console.error('Siputzx Error:', e.message);
  }

  try {
    const res2 = await fetch('https://api.ryzendesu.vip/api/downloader/ytmp4?url=https://www.youtube.com/watch?v=jNQXAC9IVRw');
    const data2 = await res2.json();
    console.log('Ryzen:', data2);
  } catch (e) {
    console.error('Ryzen Error:', e.message);
  }
}

testApi();
