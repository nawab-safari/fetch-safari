import fetch from 'node-fetch';

async function testVevioz() {
  try {
    const res = await fetch('https://api.vevioz.com/api/button/mp4/jNQXAC9IVRw');
    const text = await res.text();
    console.log('Vevioz:', text.substring(0, 200));
  } catch (e) {
    console.error('Error:', e.message);
  }
}

testVevioz();
