import fetch from 'node-fetch';

async function testPiped() {
  try {
    const videoId = 'jNQXAC9IVRw'; // Me at the zoo
    const instances = [
      'https://pipedapi.kavin.rocks',
      'https://pipedapi.tokhmi.xyz',
      'https://pipedapi.smnz.de'
    ];

    for (const instance of instances) {
      console.log(`Testing ${instance}...`);
      try {
        const res = await fetch(`${instance}/streams/${videoId}`);
        if (res.ok) {
          const data = await res.json();
          console.log('Success! Found video streams:', data.videoStreams.length);
          console.log('Sample stream URL:', data.videoStreams[0].url.substring(0, 100) + '...');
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

testPiped();
