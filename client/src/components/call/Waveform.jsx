import { useEffect, useRef } from 'react';

/**
 * Live waveform visualizer reading from the ElevenLabs conversation.
 * `source` can be "input" (mic) or "output" (agent voice).
 */
export function Waveform({ conversation, source = 'input', active = true, bars = 48, height = 72 }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);
  const levelsRef = useRef(new Array(bars).fill(0));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;

    const resize = () => {
      canvas.width = canvas.offsetWidth * dpr;
      canvas.height = height * dpr;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      const w = canvas.offsetWidth;
      const h = height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let data = null;
      if (conversation && active) {
        try {
          data =
            source === 'input'
              ? conversation.getInputByteFrequencyData()
              : conversation.getOutputByteFrequencyData();
        } catch {
          data = null;
        }
      }

      const barW = w / bars;
      for (let i = 0; i < bars; i++) {
        let value = 0;
        if (data) {
          const idx = Math.floor((i / bars) * data.length);
          value = data[idx] / 255;
        }
        const levels = levelsRef.current;
        levels[i] = Math.max(levels[i] * 0.85, value);
        const level = levels[i];

        const x = i * barW + barW * 0.15;
        const barHeight = Math.max(2, level * h);
        const y = (h - barHeight) / 2;

        ctx.fillStyle = source === 'input' ? 'rgba(129,140,248,0.9)' : 'rgba(217,70,239,0.9)';
        ctx.beginPath();
        ctx.roundRect(x * dpr, y * dpr, barW * 0.7 * dpr, barHeight * dpr, 3 * dpr);
        ctx.fill();
      }
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
    };
  }, [conversation, source, active, bars, height]);

  return <canvas ref={canvasRef} style={{ width: '100%', height }} className="pointer-events-none" />;
}
