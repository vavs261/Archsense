import { useState, useEffect, useMemo, useCallback } from 'react'
import { prompts, type GamePrompt } from './data/prompts'
import { hsbToHex, colorScore } from './utils/color'

type Phase =
  | 'start'
  | 'color' | 'color-result'
  | 'texture' | 'texture-result'
  | 'material' | 'material-result'
  | 'object' | 'object-result'
  | 'mood' | 'mood-result'
  | 'final'

type RoundKey = 'texture' | 'material' | 'object' | 'mood'

interface RoundScore {
  round: string
  score: number
  funFact: string
  userAnswer: string
  correctAnswer: string
}

/** Fetch a single option image from the backend */
async function fetchOptionImage(category: string, name: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/image/${encodeURIComponent(category)}/${encodeURIComponent(name)}`)
    if (!res.ok) return null
    const data = await res.json()
    return data.url || null
  } catch {
    return null
  }
}

function shuffleArray<T>(arr: T[]): T[] {
  const shuffled = [...arr]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

function getLeaderboard(): { name: string; score: number; date: string }[] {
  try {
    return JSON.parse(localStorage.getItem('archgame-leaderboard') || '[]')
  } catch { return [] }
}

function saveToLeaderboard(score: number) {
  const board = getLeaderboard()
  board.push({ name: 'Player', score, date: new Date().toLocaleDateString() })
  board.sort((a, b) => b.score - a.score)
  localStorage.setItem('archgame-leaderboard', JSON.stringify(board.slice(0, 20)))
}

// Fallback gradients if image fails to load
const fallbackVisuals: Record<string, string> = {
  'Mosaic': 'from-blue-500 via-amber-400 to-emerald-500',
  'Terrazzo': 'from-gray-200 via-pink-200 to-gray-300',
  'Stucco': 'from-amber-100 to-amber-200',
  'Glazed Tile': 'from-cyan-300 to-blue-400',
  'Polished Stone': 'from-gray-300 to-gray-500',
  'Brick': 'from-red-700 to-red-900',
  'Concrete': 'from-gray-400 to-gray-500',
  'Wood Grain': 'from-amber-600 to-amber-800',
  'Woven Fabric': 'from-amber-200 via-amber-300 to-amber-200',
  'Ribbed Metal': 'from-gray-400 via-gray-300 to-gray-400',
  'Rough Stone': 'from-stone-500 to-stone-700',
  'Smooth Concrete': 'from-gray-300 to-gray-400',
  'Polished Marble': 'from-white via-gray-100 to-gray-200',
  'Smooth Plaster': 'from-gray-50 to-gray-100',
  'Polished Concrete': 'from-gray-300 to-gray-400',
  'Fluted': 'from-amber-100 via-amber-50 to-amber-100',
  'Coffered': 'from-stone-400 via-stone-300 to-stone-500',
  'Brushed Metal': 'from-slate-400 via-slate-300 to-slate-400',
  'Polished Metal': 'from-gray-200 via-white to-gray-300',
  'Stone': 'from-stone-400 to-stone-600',
  'Marble': 'from-white via-gray-50 to-gray-200',
  'Sandstone': 'from-amber-300 to-amber-500',
  'Terracotta': 'from-orange-600 to-orange-800',
  'Steel': 'from-slate-300 via-slate-200 to-slate-400',
  'Glass': 'from-cyan-100 via-blue-50 to-cyan-200',
  'Wood': 'from-amber-700 to-amber-900',
  'Bamboo': 'from-lime-300 to-lime-500',
  'Copper': 'from-orange-400 to-green-700',
  'Titanium': 'from-slate-200 via-blue-100 to-slate-300',
  'Aluminum': 'from-gray-200 via-gray-100 to-gray-300',
  'Limestone': 'from-amber-100 to-amber-300',
  'Granite': 'from-gray-500 via-gray-400 to-gray-600',
  'Plaster': 'from-gray-100 to-gray-200',
  'House': 'from-blue-300 to-blue-500',
  'Church': 'from-violet-400 to-violet-600',
  'Bridge': 'from-gray-500 to-gray-700',
  'Tower': 'from-slate-500 to-slate-700',
  'Pavilion': 'from-emerald-300 to-emerald-500',
  'Museum': 'from-amber-400 to-amber-600',
  'Temple': 'from-amber-200 to-amber-400',
  'Monument': 'from-stone-400 to-stone-600',
  'Skyscraper': 'from-blue-600 to-blue-900',
  'Hotel': 'from-purple-400 to-purple-600',
  'Apartment Block': 'from-blue-400 to-blue-600',
  'Palace': 'from-amber-300 to-amber-500',
  'Cabin': 'from-amber-700 to-amber-900',
  'Office': 'from-slate-400 to-slate-600',
  'Gallery': 'from-violet-300 to-violet-500',
  'School': 'from-yellow-400 to-yellow-600',
  'Concert Hall': 'from-red-400 to-red-600',
  'Theater': 'from-red-500 to-red-700',
  'Stadium': 'from-green-500 to-green-700',
  'Chapel': 'from-violet-300 to-violet-400',
  'Mausoleum': 'from-stone-500 to-stone-700',
  'Whimsical': 'from-pink-300 via-purple-300 to-cyan-300',
  'Playful': 'from-yellow-300 via-pink-300 to-blue-300',
  'Fantastical': 'from-purple-400 via-pink-400 to-amber-300',
  'Mysterious': 'from-slate-700 via-purple-900 to-slate-900',
  'Dramatic': 'from-red-800 via-orange-600 to-amber-500',
  'Serene': 'from-sky-200 via-blue-100 to-emerald-100',
  'Grand': 'from-amber-400 via-yellow-300 to-amber-500',
  'Minimalist': 'from-gray-100 to-gray-200',
  'Solemn': 'from-gray-600 to-gray-800',
  'Industrial': 'from-gray-500 via-amber-800 to-gray-700',
  'Contemplative': 'from-indigo-200 via-blue-100 to-gray-200',
  'Harmonious': 'from-green-200 via-blue-200 to-purple-200',
  'Energetic': 'from-red-500 via-orange-400 to-yellow-400',
  'Majestic': 'from-purple-600 via-amber-400 to-purple-700',
  'Precise': 'from-slate-200 to-slate-300',
}

function ScoreBar({ score, label }: { score: number; label?: string }) {
  const pct = Math.round(score * 100)
  const barColor = score >= 0.7 ? 'bg-emerald-500' : score >= 0.4 ? 'bg-amber-500' : 'bg-red-500'
  return (
    <div className="w-full">
      {label && <p className="text-xs text-gray-400 mb-1">{label}</p>}
      <div className="h-3 bg-white/10 rounded-full overflow-hidden">
        <div className={`h-full ${barColor} rounded-full transition-all duration-1000`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-right text-sm text-gray-300 mt-1">{pct}%</p>
    </div>
  )
}

/** Image card — shows backend-served image or gradient fallback */
function OptionImage({ name, imageUrl }: { name: string; imageUrl?: string }) {
  const [failed, setFailed] = useState(false)
  const fallback = fallbackVisuals[name] || 'from-gray-600 to-gray-800'

  if (!imageUrl || failed) {
    return <div className={`w-full h-full bg-gradient-to-br ${fallback}`} />
  }

  return (
    <img
      src={imageUrl}
      alt={name}
      className="w-full h-full object-cover"
      onError={() => setFailed(true)}
    />
  )
}

export default function App() {
  const [prompt, setPrompt] = useState<GamePrompt>(() => prompts[Math.floor(Math.random() * prompts.length)])
  const [phase, setPhase] = useState<Phase>('start')
  const [scores, setScores] = useState<RoundScore[]>([])

  // Color picker
  const [hue, setHue] = useState(180)
  const [sat, setSat] = useState(50)
  const [bri, setBri] = useState(50)

  // Selection
  const [selectedOption, setSelectedOption] = useState<string | null>(null)

  // Backend-served images for the current round: { optionName: "/cache/..." }
  const [roundImages, setRoundImages] = useState<Record<string, string>>({})
  const [loadingImages, setLoadingImages] = useState(false)

  // Final comparison images
  const [finalImages, setFinalImages] = useState<{ actual: string; user: string } | null>(null)
  const [loadingFinal, setLoadingFinal] = useState(false)

  // Shuffled options
  const textureOptions = useMemo(() => shuffleArray(prompt.texture.options), [prompt])
  const materialOptions = useMemo(() => shuffleArray(prompt.material.options), [prompt])
  const objectOptions = useMemo(() => shuffleArray(prompt.object.options), [prompt])
  const moodOptions = useMemo(() => shuffleArray(prompt.mood.options), [prompt])

  const userHex = hsbToHex(hue, sat, bri)

  // Fetch images one by one when entering an option round
  useEffect(() => {
    const optionsMap: Record<string, { name: string }[]> = {
      texture: textureOptions,
      material: materialOptions,
      object: objectOptions,
      mood: moodOptions,
    }
    if (!['texture', 'material', 'object', 'mood'].includes(phase)) return

    let cancelled = false
    setLoadingImages(true)
    setRoundImages({})

    const fetchAll = async () => {
      const options = optionsMap[phase]
      for (const opt of options) {
        if (cancelled) break
        const url = await fetchOptionImage(phase, opt.name)
        if (url && !cancelled) {
          setRoundImages(prev => ({ ...prev, [opt.name]: url }))
        }
      }
      if (!cancelled) setLoadingImages(false)
    }
    fetchAll()

    return () => { cancelled = true }
  }, [phase, textureOptions, materialOptions, objectOptions, moodOptions])

  // Pre-cache the building image as soon as the game starts (during color round)
  useEffect(() => {
    if (phase === 'color') {
      fetch(`/api/image/buildings/${encodeURIComponent(`${prompt.building} by ${prompt.architect}`)}`).catch(() => {})
    }
  }, [phase, prompt.building, prompt.architect])

  // Fetch final comparison images
  useEffect(() => {
    if (phase === 'final' && scores.length === 5 && !finalImages && !loadingFinal) {
      setLoadingFinal(true)
      const userSelections: Record<string, string> = {}
      for (const s of scores) {
        userSelections[s.round.toLowerCase()] = s.userAnswer
      }
      fetch('/api/final-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          archPrompt: prompt.text,
          userSelections,
          buildingName: prompt.building,
          architect: prompt.architect,
        }),
      })
        .then(res => res.ok ? res.json() : null)
        .then(data => { if (data) setFinalImages(data) })
        .catch(() => {})
        .finally(() => setLoadingFinal(false))
    }
  }, [phase, scores, prompt.text, prompt.building, prompt.architect, finalImages, loadingFinal])

  const startNewGame = () => {
    const newPrompt = prompts[Math.floor(Math.random() * prompts.length)]
    setPrompt(newPrompt)
    setPhase('start')
    setScores([])
    setHue(180)
    setSat(50)
    setBri(50)
    setSelectedOption(null)
    setRoundImages({})
    setFinalImages(null)
  }

  const lockInColor = () => {
    const score = colorScore(userHex, prompt.color.hex)
    setScores([{
      round: 'Color',
      score,
      funFact: prompt.color.funFact,
      userAnswer: userHex,
      correctAnswer: `${prompt.color.name} (${prompt.color.hex})`,
    }])
    setPhase('color-result')
  }

  const lockInOption = (roundKey: RoundKey) => {
    if (!selectedOption) return
    const roundData = prompt[roundKey]
    const chosen = roundData.options.find(o => o.name === selectedOption)
    const score = chosen?.score ?? 0
    const roundNames: Record<RoundKey, string> = { texture: 'Texture', material: 'Material', object: 'Object', mood: 'Mood' }
    setScores(prev => [...prev, {
      round: roundNames[roundKey],
      score,
      funFact: roundData.funFact,
      userAnswer: selectedOption,
      correctAnswer: roundData.correct,
    }])
    setSelectedOption(null)
    setPhase(`${roundKey}-result` as Phase)
  }

  const nextPhase = () => {
    const flow: Phase[] = ['start', 'color', 'color-result', 'texture', 'texture-result', 'material', 'material-result', 'object', 'object-result', 'mood', 'mood-result', 'final']
    const idx = flow.indexOf(phase)
    if (idx < flow.length - 1) setPhase(flow[idx + 1])
  }

  // Save to leaderboard on final
  if (phase === 'final' && scores.length === 5) {
    const total = scores.reduce((s, r) => s + r.score, 0) / 5
    const board = getLeaderboard()
    if (!board.some(e => Math.abs(e.score - total) < 0.0001 && e.date === new Date().toLocaleDateString())) {
      saveToLeaderboard(total)
    }
  }

  const totalScore = scores.length > 0 ? scores.reduce((s, r) => s + r.score, 0) / scores.length : 0
  const leaderboard = getLeaderboard()

  // ─── START ───
  if (phase === 'start') {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-8">
        <div className="max-w-2xl text-center">
          <h1 className="text-4xl font-light mb-2 tracking-wide">ArchSense</h1>
          <p className="text-gray-500 mb-8">Can you sense the architecture?</p>
          <div className="bg-white/5 rounded-2xl p-8 mb-8 border border-white/10">
            <p className="text-lg leading-relaxed text-gray-300 italic">"{prompt.text}"</p>
          </div>
          <p className="text-sm text-gray-500 mb-6">5 rounds: Color, Texture, Material, Object, Mood</p>
          <button onClick={nextPhase}
            className="px-8 py-3 bg-violet-600 hover:bg-violet-500 rounded-xl font-medium transition-colors cursor-pointer text-lg">
            Start Game
          </button>
        </div>
      </div>
    )
  }

  // ─── COLOR ROUND ───
  if (phase === 'color') {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-8">
        <div className="max-w-xl w-full">
          <p className="text-gray-500 text-sm mb-2">Round 1 of 5</p>
          <h2 className="text-2xl font-light mb-2">What color do you sense?</h2>
          <p className="text-gray-500 text-sm mb-8 italic">"{prompt.text}"</p>
          <div className="flex gap-8 items-end mb-8">
            <div className="w-32 h-32 rounded-2xl border border-white/20 shrink-0" style={{ backgroundColor: userHex }} />
            <div className="flex-1 space-y-6">
              <div>
                <label className="text-xs text-gray-400 flex justify-between"><span>Hue</span><span>{hue}°</span></label>
                <input type="range" min={0} max={359} value={hue} onChange={e => setHue(Number(e.target.value))}
                  className="w-full h-3 rounded-full appearance-none cursor-pointer"
                  style={{ background: 'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)' }} />
              </div>
              <div>
                <label className="text-xs text-gray-400 flex justify-between"><span>Saturation</span><span>{sat}%</span></label>
                <input type="range" min={0} max={100} value={sat} onChange={e => setSat(Number(e.target.value))}
                  className="w-full h-3 rounded-full appearance-none cursor-pointer"
                  style={{ background: `linear-gradient(to right, hsl(${hue}, 0%, ${bri}%), hsl(${hue}, 100%, ${bri}%))` }} />
              </div>
              <div>
                <label className="text-xs text-gray-400 flex justify-between"><span>Brightness</span><span>{bri}%</span></label>
                <input type="range" min={0} max={100} value={bri} onChange={e => setBri(Number(e.target.value))}
                  className="w-full h-3 rounded-full appearance-none cursor-pointer"
                  style={{ background: `linear-gradient(to right, #000000, hsl(${hue}, ${sat}%, 50%))` }} />
              </div>
            </div>
          </div>
          <p className="text-center text-gray-600 text-sm mb-4">{userHex}</p>
          <button onClick={lockInColor}
            className="w-full py-3 bg-violet-600 hover:bg-violet-500 rounded-xl font-medium transition-colors cursor-pointer">
            Lock In
          </button>
        </div>
      </div>
    )
  }

  // ─── OPTION ROUNDS ───
  if (['texture', 'material', 'object', 'mood'].includes(phase)) {
    const roundKey = phase as RoundKey
    const roundNum = { texture: 2, material: 3, object: 4, mood: 5 }[roundKey]
    const optionsMap = { texture: textureOptions, material: materialOptions, object: objectOptions, mood: moodOptions }
    const options = optionsMap[roundKey]

    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center p-8">
        <div className="max-w-3xl w-full">
          <p className="text-gray-500 text-sm mb-2">Round {roundNum} of 5</p>
          <h2 className="text-2xl font-light mb-2">What {roundKey} do you sense?</h2>
          <p className="text-gray-500 text-sm mb-6 italic">"{prompt.text}"</p>

          {loadingImages && Object.keys(roundImages).length === 0 && (
            <div className="text-center py-8 mb-4">
              <div className="inline-block w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-gray-500 mt-3">Generating images... this may take a moment</p>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-8">
            {options.map((opt) => {
              const isSelected = selectedOption === opt.name
              return (
                <button
                  key={opt.name}
                  onClick={() => setSelectedOption(opt.name)}
                  className={`aspect-square rounded-xl overflow-hidden cursor-pointer border-2 transition-all relative ${
                    isSelected
                      ? 'border-violet-500 ring-2 ring-violet-500/50 scale-105'
                      : 'border-transparent hover:border-white/30'
                  }`}
                >
                  <OptionImage name={opt.name} imageUrl={roundImages[opt.name]} />
                  <span className="absolute bottom-1 left-1 right-1 text-xs font-medium text-white drop-shadow-lg bg-black/50 px-2 py-0.5 rounded text-center">
                    {opt.name}
                  </span>
                </button>
              )
            })}
          </div>

          <button
            onClick={() => lockInOption(roundKey)}
            disabled={!selectedOption}
            className="w-full py-3 bg-violet-600 hover:bg-violet-500 disabled:bg-gray-700 disabled:text-gray-500 rounded-xl font-medium transition-colors cursor-pointer disabled:cursor-not-allowed">
            Lock In
          </button>
        </div>
      </div>
    )
  }

  // ─── RESULT SCREENS ───
  if (phase.endsWith('-result') && phase !== 'final') {
    const currentScore = scores[scores.length - 1]
    if (!currentScore) return null
    const isColorRound = phase === 'color-result'

    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-8">
        <div className="max-w-xl w-full">
          <p className="text-gray-500 text-sm mb-2">Round {scores.length} Result</p>
          <h2 className="text-2xl font-light mb-6">{currentScore.round}</h2>

          {isColorRound && (
            <div className="flex gap-4 mb-6">
              <div className="flex-1 text-center">
                <div className="w-full aspect-square rounded-xl border border-white/20 mb-2" style={{ backgroundColor: currentScore.userAnswer }} />
                <p className="text-sm text-gray-400">Your pick</p>
                <p className="text-xs text-gray-600">{currentScore.userAnswer}</p>
              </div>
              <div className="flex-1 text-center">
                <div className="w-full aspect-square rounded-xl border border-white/20 mb-2" style={{ backgroundColor: prompt.color.hex }} />
                <p className="text-sm text-gray-400">Answer</p>
                <p className="text-xs text-gray-600">{currentScore.correctAnswer}</p>
              </div>
            </div>
          )}

          {!isColorRound && (
            <div className="flex gap-4 mb-6 text-center">
              <div className="flex-1">
                <div className="aspect-square rounded-xl overflow-hidden relative">
                  <OptionImage name={currentScore.userAnswer} imageUrl={roundImages[currentScore.userAnswer]} />
                  <span className="absolute bottom-1 left-1 right-1 text-xs bg-black/50 px-2 py-0.5 rounded text-center">{currentScore.userAnswer}</span>
                </div>
                <p className="text-sm text-gray-400 mt-2">Your pick</p>
              </div>
              <div className="flex-1">
                <div className="aspect-square rounded-xl overflow-hidden relative">
                  <OptionImage name={currentScore.correctAnswer} imageUrl={roundImages[currentScore.correctAnswer]} />
                  <span className="absolute bottom-1 left-1 right-1 text-xs bg-black/50 px-2 py-0.5 rounded text-center">{currentScore.correctAnswer}</span>
                </div>
                <p className="text-sm text-gray-400 mt-2">Answer</p>
              </div>
            </div>
          )}

          <ScoreBar score={currentScore.score} label="Round Score" />

          <div className="mt-6 bg-white/5 rounded-xl p-5 border border-white/10">
            <p className="text-sm text-violet-300 font-medium mb-1">Fun Fact</p>
            <p className="text-sm text-gray-300 leading-relaxed">{currentScore.funFact}</p>
          </div>

          <button onClick={nextPhase}
            className="w-full mt-6 py-3 bg-violet-600 hover:bg-violet-500 rounded-xl font-medium transition-colors cursor-pointer">
            {scores.length < 5 ? 'Next Round' : 'See Final Results'}
          </button>
        </div>
      </div>
    )
  }

  // ─── FINAL ───
  if (phase === 'final') {
    const rank = leaderboard.findIndex(e => Math.abs(e.score - totalScore) < 0.001) + 1

    return (
      <div className="min-h-screen bg-gray-950 text-white p-8">
        <div className="max-w-2xl mx-auto">
          <h2 className="text-3xl font-light text-center mb-2">Final Score</h2>
          <p className="text-center text-gray-500 mb-6">{prompt.building} by {prompt.architect}</p>

          <div className="text-center mb-8">
            <span className="text-6xl font-light">{Math.round(totalScore * 100)}%</span>
          </div>

          <ScoreBar score={totalScore} label="Overall" />

          {/* Final comparison images */}
          <div className="mt-8">
            <h3 className="text-lg font-light mb-3">Visual Comparison</h3>
            {loadingFinal && (
              <div className="text-center py-8">
                <div className="inline-block w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-gray-500 mt-3">Generating comparison images...</p>
              </div>
            )}
            {finalImages && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <img src={finalImages.actual} alt="Actual building" className="w-full rounded-xl border border-white/10 aspect-square object-cover" />
                  <p className="text-xs text-gray-500 text-center mt-2">The actual architecture</p>
                </div>
                <div>
                  <img src={finalImages.user} alt="Your version" className="w-full rounded-xl border border-white/10 aspect-square object-cover" />
                  <p className="text-xs text-gray-500 text-center mt-2">Your version</p>
                </div>
              </div>
            )}
            {!loadingFinal && !finalImages && (
              <p className="text-sm text-gray-600 text-center py-4">Start the backend server to see AI-generated comparison images</p>
            )}
          </div>

          {/* Round breakdown */}
          <div className="mt-8 space-y-3">
            {scores.map((s, i) => (
              <div key={i} className="bg-white/5 rounded-xl p-4 border border-white/10">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium">Round {i + 1}: {s.round}</span>
                  <span className="text-sm text-gray-400">{Math.round(s.score * 100)}%</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 mb-2">
                  <span>You: {s.userAnswer}</span>
                  <span>Answer: {s.correctAnswer}</span>
                </div>
                <p className="text-xs text-gray-400 italic">{s.funFact}</p>
              </div>
            ))}
          </div>

          {/* Final fun fact */}
          <div className="mt-8 bg-violet-500/10 rounded-xl p-5 border border-violet-500/20">
            <p className="text-sm text-violet-300 font-medium mb-1">About {prompt.building}</p>
            <p className="text-sm text-gray-300 leading-relaxed">{prompt.finalFunFact}</p>
          </div>

          {/* Leaderboard */}
          <div className="mt-8">
            <h3 className="text-lg font-light mb-3">Leaderboard</h3>
            {rank > 0 && (
              <p className="text-sm text-gray-400 mb-3">You ranked #{rank} out of {leaderboard.length} games</p>
            )}
            <div className="space-y-1">
              {leaderboard.slice(0, 10).map((entry, i) => {
                const isYou = i === rank - 1
                return (
                  <div key={i}
                    className={`flex justify-between text-sm px-4 py-2 rounded-lg ${isYou ? 'bg-violet-500/20 text-violet-300' : 'bg-white/5 text-gray-400'}`}>
                    <span>#{i + 1} {entry.name}{isYou ? ' (You)' : ''}</span>
                    <span>{Math.round(entry.score * 100)}%</span>
                  </div>
                )
              })}
            </div>
          </div>

          <button onClick={startNewGame}
            className="w-full mt-8 py-3 bg-violet-600 hover:bg-violet-500 rounded-xl font-medium transition-colors cursor-pointer">
            Play Again
          </button>
        </div>
      </div>
    )
  }

  return null
}
