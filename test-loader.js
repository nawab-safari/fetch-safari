import fetch from 'node-fetch';

async function testLoader() {
  try {
    const res = await fetch('https://loader.to/ajax/download.php?format=1080&url=https://www.youtube.com/watch?v=jNQXAC9IVRw');
    const data = await res.json();
    console.log('Loader:', data);
    
    if (data.id) {
      // Check progress
      for (let i = 0; i < 5; i++) {
        await new Promise(r => setTimeout(r, 2000));
        const pRes = await fetch(`https://loader.to/ajax/progress.php?id=${data.id}`);
        const pData = await pRes.json();
        console.log('Progress:', pData);
        if (pData.success === 1 && pData.download_url) {
          console.log('Download URL:', pData.download_url);
          break;
        }
      }
    }
  } catch (e) {
    console.error('Error:', e.message);
  }
}

testLoader();
