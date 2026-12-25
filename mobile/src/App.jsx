import React, { useEffect, useRef, useState } from 'react';

const DEFAULT_VIDEO = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

export default function App() {
  const [macUrl, setMacUrl] = useState(() => localStorage.getItem('flickdrop_mac_url') || 'http://192.168.1.100:45454');
  const [macName, setMacName] = useState('');
  const [online, setOnline] = useState(false);
  const [tab, setTab] = useState('file'); // 'file' | 'media'
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [mediaUrl, setMediaUrl] = useState(DEFAULT_VIDEO);
  const [toast, setToast] = useState('');

  // Flick gesture state
  const [holding, setHolding] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [transition, setTransition] = useState('transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease');
  const [hidden, setHidden] = useState(false);
  const [activeEdge, setActiveEdge] = useState('');

  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    vy: 0
  });
  const holdTimerRef = useRef(null);
  const videoRef = useRef(null);
  const fileInputRef = useRef(null);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  }

  async function checkConnection(targetUrl = macUrl) {
    const clean = targetUrl.trim().replace(/\/+$/, '');
    localStorage.setItem('flickdrop_mac_url', clean);
    try {
      const res = await fetch(`${clean}/ping`, { signal: AbortSignal.timeout(2500) });
      const data = await res.json();
      if (data.app === 'FlickDrop') {
        setOnline(true);
        setMacName(data.name || 'Mac');
        showToast(`Connected to ${data.name}`);
        return true;
      }
    } catch (_) {
      setOnline(false);
      setMacName('');
      showToast('Could not reach Mac — check Wi-Fi & IP');
    }
    return false;
  }

  useEffect(() => {
    checkConnection(macUrl);
  }, []);

  function onFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function sendToMac(edge) {
    const clean = macUrl.trim().replace(/\/+$/, '');
    if (tab === 'file') {
      if (!selectedFile) {
        showToast('Pick a photo, video, or file first');
        return;
      }
      try {
        showToast(`Flicking ${selectedFile.name}...`);
        const res = await fetch(`${clean}/upload`, {
          method: 'POST',
          headers: {
            'X-File-Name': encodeURIComponent(selectedFile.name),
            'X-File-Type': selectedFile.type || 'application/octet-stream',
            'X-Flick-Edge': edge,
            'X-Device-Name': encodeURIComponent('Android')
          },
          body: selectedFile
        });
        if (!res.ok) throw new Error('Upload failed');
        showToast(`Sent to ${macName || 'Mac'}!`);
      } catch (err) {
        showToast('Send failed — check Mac connection');
      }
    } else {
      const currentTime = videoRef.current ? videoRef.current.currentTime : 0;
      const playing = videoRef.current ? !videoRef.current.paused : true;
      if (videoRef.current) videoRef.current.pause();
      try {
        const res = await fetch(`${clean}/handoff`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Media Handoff',
            url: mediaUrl,
            currentTime,
            playing,
            edge,
            deviceName: 'Android'
          })
        });
        if (!res.ok) throw new Error('Handoff failed');
        showToast(`Handed off at ${Math.floor(currentTime)}s!`);
      } catch (_) {
        showToast('Handoff failed — check Mac connection');
      }
    }
  }

  function handlePointerDown(e) {
    if (e.target.tagName === 'VIDEO' && e.target.controls) {
      // Allow tapping play/pause; long-press or drag still initiates flick
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0
    };
    setTransition('none');
    holdTimerRef.current = setTimeout(() => {
      setHolding(true);
    }, 120);
  }

  function handlePointerMove(e) {
    const d = dragRef.current;
    if (!d.active) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const now = performance.now();
    const dt = Math.max(now - d.lastTime, 8);
    d.vx = (e.clientX - d.lastX) / dt;
    d.vy = (e.clientY - d.lastY) / dt;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.lastTime = now;

    if (Math.hypot(dx, dy) > 8) {
      setHolding(true);
    }

    setOffset({ x: dx, y: dy });

    if (dy < -70) setActiveEdge('top');
    else if (dx < -70) setActiveEdge('left');
    else if (dx > 70) setActiveEdge('right');
    else setActiveEdge('');
  }

  function handlePointerUp() {
    clearTimeout(holdTimerRef.current);
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;

    const { x, y } = offset;
    const speed = Math.hypot(d.vx, d.vy);
    const flickedTop = y < -120 || (d.vy < -0.55 && y < -40);
    const flickedLeft = x < -120 || (d.vx < -0.55 && x < -40);
    const flickedRight = x > 120 || (d.vx > 0.55 && x > 40);

    setHolding(false);
    setActiveEdge('');

    if (flickedTop || flickedLeft || flickedRight) {
      const edge = flickedTop ? 'top' : flickedLeft ? 'left' : 'right';
      const targetX = edge === 'left' ? -520 : edge === 'right' ? 520 : x * 1.8;
      const targetY = edge === 'top' ? -720 : y * 1.4;

      setTransition('transform 0.34s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.28s ease');
      setOffset({ x: targetX, y: targetY });
      setHidden(true);

      sendToMac(edge);

      setTimeout(() => {
        setTransition('none');
        setOffset({ x: 0, y: 0 });
        setHidden(false);
      }, 450);
    } else {
      setTransition('transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)');
      setOffset({ x: 0, y: 0 });
    }
  }

  const scale = holding ? 1.04 : 1;
  const rotate = Math.max(-10, Math.min(10, offset.x * 0.04));

  return (
    <div className="app">
      <div className={`edge-glow top ${activeEdge === 'top' ? 'active' : ''}`} />
      <div className={`edge-glow left ${activeEdge === 'left' ? 'active' : ''}`} />
      <div className={`edge-glow right ${activeEdge === 'right' ? 'active' : ''}`} />

      <div className="topbar">
        <div className="brand">
          <div className="logo">F</div>
          <div>
            <div className="brand-title">FlickDrop</div>
            <div className="brand-sub">{online ? `Paired with ${macName}` : 'Not connected'}</div>
          </div>
        </div>
        <div className="status-pill">
          <span className={`dot ${online ? 'online' : ''}`} />
          <span>{online ? 'Online' : 'Offline'}</span>
        </div>
      </div>

      <div className="connect-bar">
        <input
          className="input"
          value={macUrl}
          onChange={(e) => setMacUrl(e.target.value)}
          placeholder="http://192.168.1.x:45454"
        />
        <button className="btn" onClick={() => checkConnection(macUrl)}>Connect</button>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === 'file' ? 'active' : ''}`} onClick={() => setTab('file')}>
          Flick File
        </button>
        <button className={`tab ${tab === 'media' ? 'active' : ''}`} onClick={() => setTab('media')}>
          Media Handoff
        </button>
      </div>

      {tab === 'media' && (
        <div className="connect-bar">
          <input
            className="input"
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            placeholder="Paste video URL (.mp4)"
          />
        </div>
      )}

      <div className="stage">
        <div className="hint">
          Press, hold &amp; flick off the top or side edge to send to your Mac
        </div>

        <div
          className={`flick-card ${holding ? 'holding' : ''}`}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale}) rotate(${rotate}deg)`,
            opacity: hidden ? 0 : 1,
            transition
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {tab === 'file' ? (
            <>
              <div className="card-media" onClick={() => !selectedFile && fileInputRef.current?.click()}>
                {selectedFile ? (
                  selectedFile.type.startsWith('image/') ? (
                    <img src={previewUrl} alt="Preview" />
                  ) : selectedFile.type.startsWith('video/') ? (
                    <video src={previewUrl} controls playsInline />
                  ) : (
                    <div className="file-badge">{selectedFile.name}</div>
                  )
                ) : (
                  <div className="file-badge">Tap to pick a photo, video, or file</div>
                )}
              </div>
              <div className="card-footer">
                <div>
                  <div className="card-title">{selectedFile ? selectedFile.name : 'No file selected'}</div>
                  <div className="card-sub">
                    {selectedFile ? `${(selectedFile.size / 1048576).toFixed(2)} MB` : 'Ready to flick'}
                  </div>
                </div>
                <button className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>
                  Choose
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                hidden
                onChange={onFileChange}
              />
            </>
          ) : (
            <>
              <div className="card-media">
                <video ref={videoRef} src={mediaUrl} controls playsInline />
              </div>
              <div className="card-footer">
                <div>
                  <div className="card-title">Video Handoff</div>
                  <div className="card-sub">Flick up to continue on Mac</div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
