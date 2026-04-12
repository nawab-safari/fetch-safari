import youtubedl from 'youtube-dl-exec';

async function testYtdl() {
  try {
    const output = await youtubedl('https://www.youtube.com/watch?v=jNQXAC9IVRw', {
      dumpJson: true,
      noWarnings: true,
      noCallHome: true,
      noCheckCertificate: true,
      preferFreeFormats: true,
      youtubeSkipDashManifest: true,
    });
    console.log('Success!', output.title);
  } catch (e) {
    console.error('Error:', e.message);
  }
}

testYtdl();
