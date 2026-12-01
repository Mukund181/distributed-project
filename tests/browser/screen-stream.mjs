import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = 'http://localhost:3000';
const relayOnly = process.env.LOOP_TEST_RELAY === '1';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--auto-select-tab-capture-source-by-title=Loop test capture',
  '--allow-http-screen-capture',
] });
const contexts = [];
async function newPage() {
  const context = await browser.newContext(); contexts.push(context);
  await context.addInitScript(({ relayOnly, transport }) => {
    const NativePeer = window.RTCPeerConnection;
    window.testPeers = [];
    window.testIceErrors = [];
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config) {
        if (relayOnly) config = { ...config, iceTransportPolicy: 'relay', iceServers: config.iceServers.map(server => ({ ...server, urls: [server.urls].flat().filter(url => url.startsWith('turn:') && (!transport || url.endsWith('transport=' + transport))) })).filter(server => server.urls.length) };
        super(config); window.testPeers.push(this);
        this.addEventListener('icecandidateerror', e => window.testIceErrors.push({url:e.url,code:e.errorCode,text:e.errorText}));
      }
    };
  }, { relayOnly, transport: process.env.LOOP_TEST_TURN_TRANSPORT });
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  page.on('pageerror', error => console.log('PAGE ERROR', error.message));
  return page;
}
const creator = await newPage();
const viewer = await newPage();
let session, streamId;
async function state(page) {
  return page.evaluate(async () => ({
    text: document.body.innerText.slice(-1200),
    iceErrors: window.testIceErrors,
    video: [...document.querySelectorAll('video')].map(v => ({width:v.videoWidth,height:v.videoHeight,ready:v.readyState,paused:v.paused,time:v.currentTime,tracks:v.srcObject?.getTracks().map(t=>({kind:t.kind,state:t.readyState,muted:t.muted,settings:t.getSettings()}))})),
    peers: await Promise.all(window.testPeers.map(async p => ({state:p.connectionState,ice:p.iceConnectionState,signal:p.signalingState,stats:[...(await p.getStats()).values()].filter(s=>['inbound-rtp','outbound-rtp','candidate-pair'].includes(s.type))}))),
  }));
}
try {
  const fixture = await creator.context().newPage();
  await fixture.route('**/__screen-test', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Loop test capture</title><body style="background:#176ca4;color:white"><h1>Loop screen transmission test</h1><canvas width="640" height="360"></canvas><script>const c=document.querySelector("canvas"),x=c.getContext("2d");setInterval(()=>{x.fillStyle="rgb("+(Math.floor(Date.now()/50)%255)+",80,120)";x.fillRect(0,0,640,360);x.fillStyle="white";x.font="40px sans-serif";x.fillText(String(Date.now()),30,100)},100);</script>'}));
  await fixture.goto(origin+'/__screen-test');
  const response = await creator.request.post('http://localhost:4001/api/auth/register', {headers:{'x-loop-session':'1',origin},data:{name:'Screen test creator',email:`screen-${Date.now()}@loop-check.example`,password:crypto.randomUUID()}});
  assert.equal(response.status(),201); session=await response.json();
  await creator.goto(origin);
  await creator.evaluate(value=>localStorage.setItem('loop.session',JSON.stringify(value)),session);
  await creator.goto(origin+'/studio?source=screen');
  await creator.getByRole('button',{name:'Choose screen',exact:true}).click();
  await creator.getByText('Preview ready. Add a title to publish.',{exact:true}).waitFor();
  console.log('CAPTURE', JSON.stringify((await state(creator)).video));
  await creator.getByLabel('Title',{exact:true}).fill('Screen regression test');
  await creator.getByRole('button',{name:'Go live',exact:true}).click();
  await creator.getByText('Your stream is live',{exact:true}).waitFor();
  const url=await creator.locator('a[target="_blank"]').getAttribute('href');
  streamId=new URL(url).searchParams.get('stream');
  await viewer.goto(url);
  await viewer.waitForFunction(()=>{const v=document.querySelector('video');return v&&v.videoWidth>0&&v.readyState>=2&&!v.paused;},null,{timeout:35000});
  const first=await viewer.locator('video').evaluate(v=>v.getVideoPlaybackQuality().totalVideoFrames);
  await viewer.waitForFunction(frames=>document.querySelector('video').getVideoPlaybackQuality().totalVideoFrames>frames+5,first);
  console.log('PASS native tab screen capture reaches a separate guest viewer with advancing video frames');
  if (relayOnly) {
    for (const page of [creator, viewer]) {
      const types = await page.evaluate(async () => {
        const stats = await window.testPeers.at(-1).getStats();
        const pair = [...stats.values()].find(s => s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated);
        return pair && [stats.get(pair.localCandidateId)?.candidateType, stats.get(pair.remoteCandidateId)?.candidateType];
      });
      assert.deepEqual(types, ['relay', 'relay']);
    }
    console.log('PASS both browsers use TURN relay candidates (direct WebRTC disabled)');
  }
  const secondViewer = await newPage();
  await secondViewer.goto(url);
  await secondViewer.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
  console.log('PASS a second independent viewer receives the screen');
  await viewer.reload();
  await viewer.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
  console.log('PASS viewer reload receives the screen again');
  await creator.getByRole('button',{name:'End stream'}).click();
  await viewer.getByRole('heading',{name:'This stream has ended'}).waitFor();
  console.log('PASS ending the screen broadcast updates the viewer');
  await creator.evaluate(() => {
    const capture = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getDisplayMedia = options => capture({ ...options, audio: false });
  });
  await creator.getByRole('button',{name:'Choose screen',exact:true}).click();
  await creator.getByText('Preview ready. Add a title to publish.',{exact:true}).waitFor();
  assert.equal(await creator.locator('video').evaluate(v=>v.srcObject.getAudioTracks().length),0);
  await creator.getByRole('button',{name:'Go live',exact:true}).click();
  await creator.getByText('Your stream is live',{exact:true}).waitFor();
  const silentUrl=await creator.locator('a[target="_blank"]').getAttribute('href');
  streamId=new URL(silentUrl).searchParams.get('stream');
  await viewer.goto(silentUrl);
  await viewer.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
  assert.equal(await viewer.locator('video').evaluate(v=>v.srcObject.getAudioTracks().length),0);
  console.log('PASS native screen capture without audio reaches the viewer');
  await fixture.close();
  await creator.getByRole('button',{name:'Go live',exact:true}).waitFor();
  await viewer.getByRole('heading',{name:'This stream has ended'}).waitFor();
  console.log('PASS closing the shared tab stops the broadcast and releases the viewer');
} catch (error) {
  console.log('CREATOR',JSON.stringify(await state(creator)));
  console.log('VIEWER',JSON.stringify(await state(viewer)));
  throw error;
} finally {
  if(streamId&&session) await fetch(`http://localhost:4002/api/streams/${streamId}/end`,{method:'POST',headers:{authorization:'Bearer '+session.token,'content-type':'application/json'},body:'{}'});
  await browser.close();
}
