import { useState, useEffect, useRef, useCallback } from "react";

// ── constants ──────────────────────────────────────────────────────────────
const DAYS = ["月", "火", "水", "木", "金", "土", "日"];
const SLOT_START = 0;
const SLOT_END   = 95;
const TOTAL_SLOTS = 96; // 0:00 ~ 23:45

const slotToLabel = (s) => {
  const h = Math.floor(s / 4).toString().padStart(2, "0");
  const m = ((s % 4) * 15).toString().padStart(2, "0");
  return `${h}:${m}`;
};

const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => ({ slot: h * 4, label: `${String(h).padStart(2,"0")}:00` }));

const INITIAL_BANDS = [
  { id: 1, name: "Midnight Echo", genre: "ロック",  color: "#e85d75", members: ["田中", "佐藤", "鈴木", "山田"] },
  { id: 2, name: "Velvet Noise",  genre: "オルタナ", color: "#5b8dee", members: ["高橋", "伊藤", "渡辺"] },
  { id: 3, name: "Solar Bloom",   genre: "ポップ",  color: "#f5a623", members: ["小林", "加藤", "吉田", "中村", "山本"] },
];

const INITIAL_STUDIOS = [
  { id: 1, name: "スタジオA", location: "渋谷区道玄坂2-1" },
  { id: 2, name: "スタジオB", location: "新宿区高田馬場1-3" },
  { id: 3, name: "スタジオC", location: "豊島区池袋2-5" },
];

const generateId = () => Math.random().toString(36).slice(2, 9);

// ── drag grid ──────────────────────────────────────────────────────────────
function DragGrid({ avail, onChange, bandColor }) {
  const dragRef = useRef(null);
  const CELL_H = 7;
  const COL_W = 80;
  const LABEL_W = 44;

  const cellKey = (d, s) => `${d}-${s}`;

  const paint = useCallback((dayIdx, slot) => {
    if (!dragRef.current) return;
    const key = cellKey(dayIdx, slot);
    if (key === dragRef.current.lastKey) return;
    dragRef.current.lastKey = key;
    onChange(prev => {
      const next = new Set(prev);
      if (dragRef.current.mode === "add") next.add(key); else next.delete(key);
      return next;
    });
  }, [onChange]);

  const onMouseDown = (dayIdx, slot, e) => {
    e.preventDefault();
    const key = cellKey(dayIdx, slot);
    const mode = avail.has(key) ? "remove" : "add";
    dragRef.current = { painting: true, lastKey: null, mode };
    onChange(prev => { const next = new Set(prev); if (mode === "add") next.add(key); else next.delete(key); return next; });
  };
  const onMouseEnter = (dayIdx, slot) => { if (dragRef.current?.painting) paint(dayIdx, slot); };
  const onMouseUp = () => { dragRef.current = null; };

  useEffect(() => {
    window.addEventListener("mouseup", onMouseUp);
    return () => window.removeEventListener("mouseup", onMouseUp);
  }, []);

  return (
    <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: 500, userSelect: "none" }}>
      <div style={{ display: "flex", minWidth: LABEL_W + COL_W * 7 }}>
        {/* time labels */}
        <div style={{ width: LABEL_W, flexShrink: 0, position: "relative", height: TOTAL_SLOTS * CELL_H + 24 }}>
          <div style={{ height: 24 }} />
          {HOUR_LABELS.map(({ slot, label }) => (
            <div key={slot} style={{ position: "absolute", top: 24 + slot * CELL_H - 7, right: 6, fontSize: 10, color: "#5a5a70", whiteSpace: "nowrap" }}>{label}</div>
          ))}
        </div>
        {/* day columns */}
        {DAYS.map((day, dayIdx) => (
          <div key={day} style={{ width: COL_W, flexShrink: 0 }}>
            <div style={{ height: 24, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#9999aa", fontWeight: 600 }}>{day}</div>
            <div style={{ position: "relative", height: TOTAL_SLOTS * CELL_H }}>
              {HOUR_LABELS.map(({ slot }) => (
                <div key={slot} style={{ position: "absolute", top: slot * CELL_H, left: 1, right: 1, borderTop: "1px solid rgba(255,255,255,0.06)", pointerEvents: "none" }} />
              ))}
              {Array.from({ length: TOTAL_SLOTS }, (_, s) => {
                const on = avail.has(cellKey(dayIdx, s));
                return (
                  <div key={s} style={{
                    position: "absolute", top: s * CELL_H, left: 1, right: 1, height: CELL_H - 1,
                    background: on ? bandColor + "cc" : "transparent", borderRadius: 1, cursor: "crosshair",
                  }}
                    onMouseDown={(e) => onMouseDown(dayIdx, s, e)}
                    onMouseEnter={() => onMouseEnter(dayIdx, s)}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── overlap heatmap ────────────────────────────────────────────────────────
function OverlapGrid({ band, availabilities, bandColor }) {
  const CELL_H = 7;
  const COL_W = 80;
  const LABEL_W = 44;
  const total = band.members.length;

  const getCount = (dayIdx, slot) => {
    const key = `${dayIdx}-${slot}`;
    return band.members.filter(m => {
      const av = availabilities[`${band.id}-${m}`];
      return av && av.has(key);
    }).length;
  };

  const colorForRatio = (r) => {
    if (r === 0) return "transparent";
    if (r <= 0.25) return "#7c3aed33";
    if (r <= 0.5)  return "#7c3aed66";
    if (r <= 0.75) return "#5b8dee99";
    if (r < 1)     return "#5b8deecc";
    return bandColor + "dd";
  };

  // find contiguous all-member blocks (≥ 30 min = 2 slots)
  const fullBlocks = [];
  DAYS.forEach((day, dayIdx) => {
    let start = null;
    for (let s = SLOT_START; s <= SLOT_END + 1; s++) {
      const full = s <= SLOT_END && total > 0 && getCount(dayIdx, s) === total;
      if (full && start === null) start = s;
      if (!full && start !== null) {
        if (s - start >= 2) fullBlocks.push({ day, start, end: s - 1 });
        start = null;
      }
    }
  });

  return (
    <div>
      <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: 500, userSelect: "none" }}>
        <div style={{ display: "flex", minWidth: LABEL_W + COL_W * 7 }}>
          <div style={{ width: LABEL_W, flexShrink: 0, position: "relative", height: TOTAL_SLOTS * CELL_H + 24 }}>
            <div style={{ height: 24 }} />
            {HOUR_LABELS.map(({ slot, label }) => (
              <div key={slot} style={{ position: "absolute", top: 24 + slot * CELL_H - 7, right: 6, fontSize: 10, color: "#5a5a70", whiteSpace: "nowrap" }}>{label}</div>
            ))}
          </div>
          {DAYS.map((day, dayIdx) => (
            <div key={day} style={{ width: COL_W, flexShrink: 0 }}>
              <div style={{ height: 24, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#9999aa", fontWeight: 600 }}>{day}</div>
              <div style={{ position: "relative", height: TOTAL_SLOTS * CELL_H }}>
                {HOUR_LABELS.map(({ slot }) => (
                  <div key={slot} style={{ position: "absolute", top: slot * CELL_H, left: 1, right: 1, borderTop: "1px solid rgba(255,255,255,0.06)", pointerEvents: "none" }} />
                ))}
                {Array.from({ length: TOTAL_SLOTS }, (_, s) => {
                  const count = getCount(dayIdx, s);
                  return (
                    <div key={s} title={`${day}曜 ${slotToLabel(s)} — ${count}/${total}名`} style={{
                      position: "absolute", top: s * CELL_H, left: 1, right: 1, height: CELL_H - 1,
                      background: colorForRatio(total > 0 ? count / total : 0), borderRadius: 1,
                    }} />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* full-overlap summary */}
      <div style={{ marginTop: "1rem" }}>
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: "#6b6b80", marginBottom: 8, textTransform: "uppercase" }}>
          全員一致の空き時間
        </div>
        {fullBlocks.length === 0 ? (
          <div style={{ fontSize: 13, color: "#6b6b80" }}>まだ全員が重なっている時間帯はありません</div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {fullBlocks.map((b, i) => (
              <div key={i} style={{ padding: "6px 14px", borderRadius: 999, fontSize: 12, fontWeight: 600, background: bandColor + "22", border: `1px solid ${bandColor}66`, color: bandColor }}>
                {b.day}曜　{slotToLabel(b.start)} 〜 {slotToLabel(b.end + 1)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* legend */}
      <div style={{ marginTop: 12, display: "flex", gap: 16, flexWrap: "wrap" }}>
        {[["#7c3aed66","1〜25%"],["#7c3aed99","26〜50%"],["#5b8dee99","51〜75%"],["#5b8deecc","76〜99%"],[bandColor+"dd","全員OK"]].map(([c,l]) => (
          <span key={l} style={{ fontSize: 11, color: "#6b6b80", display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: c, display: "inline-block" }} />{l}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── main ───────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab] = useState("schedule");
  const [scheduleView, setScheduleView] = useState("input");
  const [bands, setBands] = useState(INITIAL_BANDS);
  const [selectedBand, setSelectedBand] = useState(INITIAL_BANDS[0]);
  const [activeAvailMember, setActiveAvailMember] = useState(INITIAL_BANDS[0].members[0]);
  // { `${bandId}-${member}` : Set<"dayIdx-slot"> }
  const [availabilities, setAvailabilities] = useState({});
  const [studios, setStudios] = useState(INITIAL_STUDIOS);
  const [studioModal, setStudioModal] = useState(null);
  const [studioForm, setStudioForm] = useState({ name: "", location: "" });
  const [reservations, setReservations] = useState([
    { id: "r1", bandId: 1, studio: 1, day: "土", time: "14:00", confirmed: true },
    { id: "r2", bandId: 2, studio: 2, day: "日", time: "16:00", confirmed: false },
  ]);
  const [attendances, setAttendances] = useState({});
  const [newReservation, setNewReservation] = useState({ studio: 1, day: "土", time: "14:00" });
  const [notification, setNotification] = useState(null);
  const [showNewBandModal, setShowNewBandModal] = useState(false);
  const [newBand, setNewBand] = useState({ name: "", genre: "", members: "" });

  useEffect(() => {
    if (selectedBand) setActiveAvailMember(selectedBand.members[0]);
  }, [selectedBand]);

  const showNotif = (msg, type = "success") => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const getMemberAvail = (bandId, member) => availabilities[`${bandId}-${member}`] || new Set();
  const setMemberAvail = (bandId, member, updater) => {
    const key = `${bandId}-${member}`;
    setAvailabilities(prev => ({ ...prev, [key]: updater(prev[key] || new Set()) }));
  };

  const addReservation = () => {
    setReservations(prev => [...prev, { id: generateId(), bandId: selectedBand.id, ...newReservation, confirmed: false }]);
    showNotif(`${selectedBand.name} のスタジオ予約を追加しました`);
  };

  const toggleAttendance = (resId, member) => {
    const key = `${resId}-${member}`;
    setAttendances(prev => {
      const cur = prev[key];
      const next = cur === "yes" ? "no" : cur === "no" ? undefined : "yes";
      const u = { ...prev }; if (next === undefined) delete u[key]; else u[key] = next; return u;
    });
  };

  const getAttendance = (resId, member) => attendances[`${resId}-${member}`];
  const getBand   = (id) => bands.find(b => b.id === id);
  const getStudio = (id) => studios.find(s => s.id === id);

  const openAddStudio  = () => { setStudioForm({ name: "", location: "" }); setStudioModal({ mode: "add" }); };
  const openEditStudio = (s) => { setStudioForm({ name: s.name, location: s.location }); setStudioModal({ mode: "edit", studio: s }); };
  const saveStudio = () => {
    if (!studioForm.name.trim()) return;
    if (studioModal.mode === "add") {
      setStudios(prev => [...prev, { id: Date.now(), ...studioForm }]);
      showNotif("スタジオを追加しました");
    } else {
      setStudios(prev => prev.map(s => s.id === studioModal.studio.id ? { ...s, ...studioForm } : s));
      showNotif("スタジオ情報を更新しました");
    }
    setStudioModal(null);
  };
  const deleteStudio = (id) => {
    setStudios(prev => prev.filter(s => s.id !== id));
    setReservations(prev => prev.filter(r => r.studio !== id));
    showNotif("スタジオを削除しました");
  };

  const addBand = () => {
    if (!newBand.name.trim()) return;
    const colors = ["#a855f7","#10b981","#f97316","#06b6d4","#ec4899"];
    setBands(prev => [...prev, {
      id: Date.now(), name: newBand.name, genre: newBand.genre,
      color: colors[prev.length % colors.length],
      members: newBand.members.split(/[,、]/).map(s => s.trim()).filter(Boolean),
    }]);
    setNewBand({ name: "", genre: "", members: "" });
    setShowNewBandModal(false);
    showNotif("バンドを追加しました");
  };

  const myReservations = reservations.filter(r => r.bandId === selectedBand.id);

  // ── styles ─────────────────────────────────────────────────────────────
  const S = {
    app:  { fontFamily: "'Noto Sans JP','Hiragino Sans',sans-serif", minHeight: "100vh", background: "#0f0f13", color: "#f0eee8" },
    hdr:  { background: "#1a1a2e", borderBottom: "1px solid rgba(255,255,255,0.07)" },
    hdrI: { maxWidth: 900, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 60, padding: "0 1.5rem" },
    logo: { fontSize: 18, fontWeight: 700, letterSpacing: "0.02em" },
    tbr:  { background: "#13131a", borderBottom: "1px solid rgba(255,255,255,0.07)" },
    tbrI: { maxWidth: 900, margin: "0 auto", display: "flex", padding: "0 1.5rem" },
    tab:  (a) => ({ padding: "0.7rem 1.1rem", fontSize: 13, fontWeight: 500, cursor: "pointer", border: "none", background: "none", color: a ? "#f0eee8" : "#6b6b80", borderBottom: a ? "2px solid #e85d75" : "2px solid transparent", transition: "all 0.15s", whiteSpace: "nowrap" }),
    main: { maxWidth: 900, margin: "0 auto", padding: "1.5rem" },
    card: { background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12, padding: "1.25rem", marginBottom: "1rem" },
    lbl:  { fontSize: 11, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "#6b6b80", marginBottom: 8, display: "block" },
    pill: (band, sel) => ({ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 999, cursor: "pointer", border: sel ? `1.5px solid ${band.color}` : "1.5px solid rgba(255,255,255,0.1)", background: sel ? `${band.color}22` : "transparent", color: sel ? band.color : "#9999aa", fontSize: 13, fontWeight: sel ? 600 : 400, transition: "all 0.15s", marginRight: 8, marginBottom: 8 }),
    dot:  (c) => ({ width: 8, height: 8, borderRadius: "50%", background: c }),
    btn:  (v="primary") => ({ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer", background: v === "primary" ? "#e85d75" : "transparent", color: v === "primary" ? "#fff" : "#c0b8d0", border: v === "primary" ? "none" : "1px solid rgba(255,255,255,0.1)" }),
    seg:  (a) => ({ padding: "5px 16px", fontSize: 12, fontWeight: 600, cursor: "pointer", borderRadius: 6, background: a ? "#e85d75" : "transparent", color: a ? "#fff" : "#6b6b80", border: "none" }),
    inp:  { background: "#0f0f1a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "8px 12px", color: "#f0eee8", fontSize: 13, width: "100%", boxSizing: "border-box" },
    sel:  { background: "#0f0f1a", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "8px 12px", color: "#f0eee8", fontSize: 13 },
    bdg:  (t) => ({ display: "inline-block", padding: "2px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: t === "ok" ? "#16a34a22" : "#dc262622", color: t === "ok" ? "#4ade80" : "#f87171" }),
    mdl:  { position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 },
    mdlB: { background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16, padding: "2rem", width: 360 },
    ntf:  (t) => ({ position: "fixed", bottom: 24, right: 24, padding: "12px 20px", borderRadius: 10, background: t === "success" ? "#16a34a" : "#dc2626", color: "#fff", fontSize: 13, fontWeight: 600, zIndex: 200 }),
    att:  (v) => ({ width: 28, height: 28, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, cursor: "pointer", background: v === "yes" ? "#16a34a22" : v === "no" ? "#dc262622" : "#ffffff11", border: `1px solid ${v === "yes" ? "#4ade8066" : v === "no" ? "#f8717166" : "rgba(255,255,255,0.1)"}` }),
  };

  return (
    <div style={S.app}>
      {notification && <div style={S.ntf(notification.type)}>{notification.msg}</div>}

      <div style={S.hdr}>
        <div style={S.hdrI}>
          <div style={S.logo}>🎸 <span style={{ color: "#e85d75" }}>軽音</span>スケジューラー</div>
          <button style={S.btn("ghost")} onClick={() => setShowNewBandModal(true)}>+ バンド追加</button>
        </div>
      </div>

      <div style={S.tbr}>
        <div style={S.tbrI}>
          {[["schedule","📅 空き時間"],["studio","🎙 スタジオ予約"],["attendance","✅ 出欠確認"],["overview","📋 バンド一覧"]].map(([k,l]) => (
            <button key={k} style={S.tab(tab===k)} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      </div>

      <div style={S.main}>
        {tab !== "overview" && (
          <div style={{ marginBottom: "1.25rem" }}>
            <span style={S.lbl}>バンドを選択</span>
            <div>{bands.map(b => (
              <span key={b.id} style={S.pill(b, selectedBand?.id===b.id)} onClick={() => setSelectedBand(b)}>
                <span style={S.dot(b.color)} />{b.name}
              </span>
            ))}</div>
          </div>
        )}

        {/* ── SCHEDULE ── */}
        {tab === "schedule" && selectedBand && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "1rem" }}>
              <div style={{ background: "#1a1a2e", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: 3, display: "flex" }}>
                <button style={S.seg(scheduleView==="input")}   onClick={() => setScheduleView("input")}>個人入力</button>
                <button style={S.seg(scheduleView==="overlap")} onClick={() => setScheduleView("overlap")}>全員の重複</button>
              </div>
              <span style={{ fontSize: 11, color: "#5a5a70" }}>ドラッグで範囲選択 · 15分刻み · 24時間</span>
            </div>

            {scheduleView === "input" && (
              <div style={S.card}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: "1rem", borderBottom: "1px solid rgba(255,255,255,0.07)", paddingBottom: "0.75rem" }}>
                  {selectedBand.members.map(m => {
                    const hasData = getMemberAvail(selectedBand.id, m).size > 0;
                    const isActive = activeAvailMember === m;
                    return (
                      <button key={m} onClick={() => setActiveAvailMember(m)} style={{ padding: "5px 14px", fontSize: 13, fontWeight: isActive ? 600 : 400, borderRadius: 8, cursor: "pointer", border: "none", background: isActive ? selectedBand.color+"33" : "transparent", color: isActive ? selectedBand.color : "#9999aa", position: "relative" }}>
                        {m}
                        {hasData && <span style={{ position: "absolute", top: 3, right: 3, width: 5, height: 5, borderRadius: "50%", background: selectedBand.color }} />}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 13, color: "#9999aa" }}>{activeAvailMember} の空き時間</span>
                  <button style={{ ...S.btn("ghost"), fontSize: 11, padding: "3px 10px", color: "#f87171", border: "1px solid #f8717144" }}
                    onClick={() => setMemberAvail(selectedBand.id, activeAvailMember, () => new Set())}>クリア</button>
                </div>

                <DragGrid
                  avail={getMemberAvail(selectedBand.id, activeAvailMember)}
                  onChange={(updater) => setMemberAvail(selectedBand.id, activeAvailMember, updater)}
                  bandColor={selectedBand.color}
                />
              </div>
            )}

            {scheduleView === "overlap" && (
              <div style={S.card}>
                <div style={{ marginBottom: "0.75rem" }}>
                  <span style={{ fontSize: 13, color: "#9999aa" }}>{selectedBand.name} · {selectedBand.members.length}名の空き時間ヒートマップ</span>
                </div>
                <OverlapGrid band={selectedBand} availabilities={availabilities} bandColor={selectedBand.color} />
              </div>
            )}
          </>
        )}

        {/* ── STUDIO ── */}
        {tab === "studio" && selectedBand && (
          <>
            <div style={S.card}>
              <span style={S.lbl}>スタジオ予約を追加</span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 10, alignItems: "end" }}>
                <div>
                  <div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>スタジオ</div>
                  <select style={S.sel} value={newReservation.studio} onChange={e => setNewReservation(p => ({ ...p, studio: Number(e.target.value) }))}>
                    {studios.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>曜日</div>
                  <select style={S.sel} value={newReservation.day} onChange={e => setNewReservation(p => ({ ...p, day: e.target.value }))}>
                    {DAYS.map(d => <option key={d} value={d}>{d}曜日</option>)}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>開始時間</div>
                  <select style={S.sel} value={newReservation.time} onChange={e => setNewReservation(p => ({ ...p, time: e.target.value }))}>
                    {Array.from({ length: TOTAL_SLOTS }, (_, i) => slotToLabel(i)).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <button style={S.btn()} onClick={addReservation}>予約追加</button>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={S.lbl}>スタジオ一覧</span>
              <button style={{ ...S.btn("ghost"), fontSize: 12, padding: "5px 12px" }} onClick={openAddStudio}>+ スタジオ追加</button>
            </div>
            {studios.length === 0 && <div style={{ ...S.card, color: "#6b6b80", textAlign: "center", padding: "1.5rem" }}>スタジオが登録されていません</div>}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: "1.25rem" }}>
              {studios.map(s => (
                <div key={s.id} style={{ ...S.card, marginBottom: 0, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{s.name}</div>
                    <div style={{ fontSize: 12, color: "#6b6b80", marginTop: 2 }}>📍 {s.location}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button style={{ ...S.btn("ghost"), fontSize: 12, padding: "4px 10px" }} onClick={() => openEditStudio(s)}>編集</button>
                    <button style={{ ...S.btn("ghost"), fontSize: 12, padding: "4px 10px", color: "#f87171" }} onClick={() => deleteStudio(s.id)}>削除</button>
                  </div>
                </div>
              ))}
            </div>

            <span style={S.lbl}>{selectedBand.name} の予約一覧</span>
            {myReservations.length === 0 && <div style={{ ...S.card, color: "#6b6b80", textAlign: "center", padding: "2rem" }}>予約がありません</div>}
            {myReservations.map(r => (
              <div key={r.id} style={S.card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{getStudio(r.studio)?.name} · {r.day}曜日 {r.time}〜</div>
                    <div style={{ fontSize: 12, color: "#6b6b80", marginTop: 3 }}>バンド: {getBand(r.bandId)?.name}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={S.bdg(r.confirmed ? "ok" : "ng")}>{r.confirmed ? "確定" : "仮予約"}</span>
                    <button style={{ ...S.btn("ghost"), fontSize: 12, padding: "4px 10px" }} onClick={() => { setReservations(prev => prev.map(x => x.id===r.id ? { ...x, confirmed: !x.confirmed } : x)); showNotif("予約状態を更新しました"); }}>{r.confirmed ? "仮に戻す" : "確定する"}</button>
                    <button style={{ ...S.btn("ghost"), fontSize: 12, padding: "4px 10px", color: "#f87171" }} onClick={() => { setReservations(prev => prev.filter(x => x.id!==r.id)); showNotif("削除しました"); }}>削除</button>
                  </div>
                </div>
              </div>
            ))}
          </>
        )}

        {/* ── ATTENDANCE ── */}
        {tab === "attendance" && selectedBand && (
          <>
            {myReservations.length === 0 && <div style={{ ...S.card, color: "#6b6b80", textAlign: "center", padding: "2rem" }}>予約がありません。まずスタジオ予約タブから予約を追加してください。</div>}
            {myReservations.map(r => {
              const yesCount = selectedBand.members.filter(m => getAttendance(r.id,m)==="yes").length;
              const noCount  = selectedBand.members.filter(m => getAttendance(r.id,m)==="no").length;
              return (
                <div key={r.id} style={S.card}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>{getStudio(r.studio)?.name} · {r.day}曜日 {r.time}〜</div>
                      <div style={{ fontSize: 12, color: "#6b6b80", marginTop: 2 }}>出席: {yesCount}名 ／ 欠席: {noCount}名 ／ 未回答: {selectedBand.members.length-yesCount-noCount}名</div>
                    </div>
                    <span style={S.bdg(r.confirmed?"ok":"ng")}>{r.confirmed?"確定":"仮予約"}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {selectedBand.members.map(m => {
                      const val = getAttendance(r.id, m);
                      return (
                        <div key={m} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", background: "#0f0f1a", borderRadius: 8 }}>
                          <span style={{ fontSize: 14 }}>{m}</span>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <span style={{ fontSize: 11, color: val==="yes"?"#4ade80":val==="no"?"#f87171":"#6b6b80", marginRight: 4 }}>{val==="yes"?"参加":val==="no"?"欠席":"未回答"}</span>
                            <div style={S.att(val==="yes"?"yes":undefined)} onClick={() => toggleAttendance(r.id,m)}><span style={{ color: val==="yes"?"#4ade80":"#3a3a50" }}>○</span></div>
                            <div style={S.att(val==="no"?"no":undefined)} onClick={() => { const k=`${r.id}-${m}`; setAttendances(prev => { const u={...prev}; if(prev[k]==="no") delete u[k]; else u[k]="no"; return u; }); }}><span style={{ color: val==="no"?"#f87171":"#3a3a50" }}>✕</span></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <button style={{ ...S.btn("ghost"), marginTop: "1rem", width: "100%", fontSize: 12 }} onClick={() => showNotif(`${selectedBand.name} のメンバーに通知を送信しました`)}>📣 全メンバーに出欠確認を通知</button>
                </div>
              );
            })}
          </>
        )}

        {/* ── OVERVIEW ── */}
        {tab === "overview" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 8 }}>
            {bands.map(b => {
              const myRes = reservations.filter(r => r.bandId===b.id);
              return (
                <div key={b.id} style={{ ...S.card, borderTop: `3px solid ${b.color}` }}>
                  <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{b.name}</div>
                  <div style={{ fontSize: 12, color: "#6b6b80", marginBottom: "0.75rem" }}>{b.genre}</div>
                  <div style={{ fontSize: 12, marginBottom: 4 }}><span style={{ color: "#6b6b80" }}>メンバー </span><span style={{ fontWeight: 600 }}>{b.members.length}名</span></div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: "0.75rem" }}>
                    {b.members.map(m => <span key={m} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#ffffff0d", color: "#9999aa" }}>{m}</span>)}
                  </div>
                  <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: 10, fontSize: 12 }}>
                    <span style={{ color: "#6b6b80" }}>予約 </span><span style={{ fontWeight: 600 }}>{myRes.length}件</span>
                    {myRes.length>0 && <span style={{ ...S.bdg("ok"), marginLeft: 8 }}>{myRes.filter(r=>r.confirmed).length}件確定</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* studio modal */}
      {studioModal && (
        <div style={S.mdl} onClick={() => setStudioModal(null)}>
          <div style={S.mdlB} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 17, fontWeight: 700, marginBottom: "1.25rem" }}>{studioModal.mode==="add"?"スタジオを追加":"スタジオを編集"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div><div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>スタジオ名 *</div><input style={S.inp} placeholder="例: スタジオA" value={studioForm.name} onChange={e => setStudioForm(p => ({ ...p, name: e.target.value }))} /></div>
              <div><div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>場所</div><input style={S.inp} placeholder="例: 渋谷区道玄坂2-1" value={studioForm.location} onChange={e => setStudioForm(p => ({ ...p, location: e.target.value }))} /></div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                <button style={S.btn("ghost")} onClick={() => setStudioModal(null)}>キャンセル</button>
                <button style={S.btn()} onClick={saveStudio}>{studioModal.mode==="add"?"追加する":"保存する"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* new band modal */}
      {showNewBandModal && (
        <div style={S.mdl} onClick={() => setShowNewBandModal(false)}>
          <div style={S.mdlB} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 17, fontWeight: 700, marginBottom: "1.25rem" }}>新しいバンドを追加</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div><div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>バンド名 *</div><input style={S.inp} placeholder="例: Midnight Echo" value={newBand.name} onChange={e => setNewBand(p => ({ ...p, name: e.target.value }))} /></div>
              <div><div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>ジャンル</div><input style={S.inp} placeholder="例: ロック、ポップ" value={newBand.genre} onChange={e => setNewBand(p => ({ ...p, genre: e.target.value }))} /></div>
              <div><div style={{ fontSize: 12, color: "#6b6b80", marginBottom: 4 }}>メンバー（カンマ区切り）</div><input style={S.inp} placeholder="例: 田中、佐藤、鈴木" value={newBand.members} onChange={e => setNewBand(p => ({ ...p, members: e.target.value }))} /></div>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                <button style={S.btn("ghost")} onClick={() => setShowNewBandModal(false)}>キャンセル</button>
                <button style={S.btn()} onClick={addBand}>追加する</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
