import fetch from 'node-fetch';

async function testApis() {
  const urls = [
    'https://api.akuari.my.id/downloader/yt1?link=https://www.youtube.com/watch?v=jNQXAC9IVRw',
    'https://aemt.me/youtube?url=https://www.youtube.com/watch?v=jNQXAC9IVRw&filter=audioandvideo',
    'https://api.lolhuman.xyz/api/ytvideo?apikey=APIKEY&url=https://www.youtube.com/watch?v=jNQXAC9IVRw',
    'https://api.zahwazein.xyz/downloader/youtube?apikey=zenzkey_41b4fe7a5d&url=https://www.youtube.com/watch?v=jNQXAC9IVRw'
  ];

  for (const url of urls) {
    console.log(`Testing ${url}...`);
    try {
      const res = await fetch(url);
      const text = await res.text();
      console.log('Status:', res.status);
      console.log('Response:', text.substring(0, 150));
    } catch (e) {
      console.error('Error:', e.message);
    }
  }
}

testApis();
