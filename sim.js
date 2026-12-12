// Çizgi izleyen robot: simülasyon çekirdeği (çizim yok, sadece fizik ve PID)
(function (g) {
  const W = 1000, H = 600;
  const TRACKS = {
    kolay: { f: t => 1 + 0.22 * Math.cos(3 * t), ax: 390, ay: 215 },
    zor: { f: t => 1 + 0.17 * Math.cos(5 * t) + 0.07 * Math.sin(2 * t), ax: 385, ay: 212 }
  };
  const SENS = [24, 12, 0, -12, -24]; // sensörlerin yanal konumu (pozitif = sol)
  const AHEAD = 30;  // sensör çubuğunun robot merkezine uzaklığı
  const LW = 8;      // çizginin yarı genişliği
  const SOFT = 10;   // sensörün çizgiyi "yarım" gördüğü geçiş bölgesi
  const TAU = 0.15;   // motor ataleti (saniye)
  const DELAY = 0.04; // sensör okuma gecikmesi (saniye)

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function buildTrack(name) {
    const { f, ax, ay } = TRACKS[name], N = 900, p = [];
    for (let i = 0; i < N; i++) {
      const t = i / N * Math.PI * 2, r = f(t);
      p.push([500 + ax * r * Math.cos(t), 300 + ay * r * Math.sin(t)]);
    }
    return p;
  }

  function segDist(px, py, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
    return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
  }

  // Pistte (x,y)'ye en yakın nokta. win verilirse sadece from±win aralığına bakar.
  function nearest(tr, x, y, from, win) {
    const N = tr.length, n = win ? win * 2 + 1 : N;
    let best = Infinity, bi = 0;
    for (let k = 0; k < n; k++) {
      const i = win ? (from - win + k + N) % N : k;
      const d = segDist(x, y, tr[i], tr[(i + 1) % N]);
      if (d < best) { best = d; bi = i; }
    }
    return [best, bi];
  }

  function create(trackName) {
    const tr = buildTrack(trackName);
    const [x0, y0] = tr[0], [x1, y1] = tr[1];
    const th = Math.atan2(y1 - y0, x1 - x0);
    // Robot çizginin biraz sağında ve hafif yamuk başlar: kontrolcünün düzeltmesini görürsün
    return {
      tr, track: trackName,
      x: x0 - Math.sin(th) * 14, y: y0 + Math.cos(th) * 14, th: th + 0.3,
      idx: 0, I: 0, pe: 0, dF: 0, e: 0, u: 0, om: 0, lostT: 0, flips: 0, side: 0, buf: [], backT: 0, prog: 0, lastSign: 1, lost: false, off: false,
      r: [0, 0, 0, 0, 0], t: 0,
      lap: { start: 0, sum: 0, n: 0, lost: 0 }, laps: []
    };
  }

  function step(s, P, dt) {
    const c = Math.cos(s.th), sn = Math.sin(s.th);
    const lx = sn, ly = -c; // robotun sol yönü (ekran koordinatlarında y aşağı)
    const sx = s.x + c * AHEAD, sy = s.y + sn * AHEAD;

    // 1) Sensörleri oku
    let sum = 0, wsum = 0;
    for (let k = 0; k < SENS.length; k++) {
      const d = nearest(s.tr, sx + lx * SENS[k], sy + ly * SENS[k], s.idx, 70)[0];
      const r = d <= LW ? 1 : d >= LW + SOFT ? 0 : 1 - (d - LW) / SOFT;
      s.r[k] = r; sum += r; wsum += r * SENS[k] / 12;
    }

    // 2) Hata: çizgi sensör dizisinin neresinde? (-2 sağ uç ... +2 sol uç)
    let e;
    if (sum < 0.05) { e = 3 * s.lastSign; s.lost = true; }
    else {
      e = wsum / sum; s.lost = false;
      if (Math.abs(e) > 0.2) s.lastSign = Math.sign(e);
    }

    // Gerçek robotta okuma + işleme biraz sürer: kontrolcü hatayı gecikmeli görür
    s.buf.push(e);
    const lag = Math.round((P.delay ?? DELAY) / dt);
    while (s.buf.length > lag + 1) s.buf.shift();
    e = s.buf[0];

    // 3) PID
    s.I = clamp(s.I + e * dt, -4, 4);                 // integral (sınırlı: anti-windup)
    const d = (e - s.pe) / dt;
    s.dF += (d - s.dF) * Math.min(1, dt * 40);        // türevi biraz yumuşat
    s.pe = e;
    const u = P.kp * e + P.ki * s.I + P.kd * s.dF;
    const cmd = clamp(u, -7, 7);                      // motorların dönme sınırı
    s.om += (cmd - s.om) * Math.min(1, dt / (P.tau ?? TAU));     // motorlar komuta anında değil, gecikmeyle uyar
    const om = s.om;

    // 4) Hareket
    s.th -= om * dt;
    s.x += Math.cos(s.th) * P.v * dt;
    s.y += Math.sin(s.th) * P.v * dt;
    const side = e > 0.4 ? 1 : e < -0.4 ? -1 : 0;     // salınım sayacı: çizgi bir sağda bir solda mı?
    if (side && s.side && side !== s.side) s.flips++;
    if (side) s.side = side;
    s.u = om; s.e = e; s.t += dt;
    s.lostT = s.lost ? s.lostT + dt : 0;

    // 5) Tur takibi
    let [dist, idx] = nearest(s.tr, s.x, s.y, s.idx, 40);
    if (dist > 50) [dist, idx] = nearest(s.tr, s.x, s.y);
    const N = s.tr.length;
    let di = idx - s.idx;                             // pist boyunca ne kadar ilerledi?
    if (di > N / 2) di -= N; else if (di < -N / 2) di += N;
    s.prog += di;
    if (s.prog >= N * (s.laps.length + 1)) {          // tam bir tur ileri gidildiyse
      s.laps.push({ time: s.t - s.lap.start, err: s.lap.sum / s.lap.n, lost: s.lap.lost / s.lap.n });
      s.lap = { start: s.t, sum: 0, n: 0, lost: 0 };
    }
    s.idx = idx;
    const a = s.tr[idx], b = s.tr[(idx + 1) % N];
    const fwd = (Math.cos(s.th) * (b[0] - a[0]) + Math.sin(s.th) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    s.backT = fwd < -0.3 ? s.backT + dt : 0;          // pisti ters yönde mi gidiyor?
    s.lap.sum += Math.min(Math.abs(e), 3); s.lap.n++;
    if (s.lost) s.lap.lost++;
    s.off = dist > 140 || s.lostT > 2.5 || s.backT > 1 || s.x < -40 || s.x > W + 40 || s.y < -40 || s.y > H + 40;
  }

  const api = { create, step, TRACKS, SENS, AHEAD, LW, W, H };
  if (typeof module !== 'undefined') module.exports = api; else g.Sim = api;
})(this);
