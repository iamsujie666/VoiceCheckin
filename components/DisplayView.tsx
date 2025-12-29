import React, { useEffect, useState, useRef, useMemo } from 'react';
import { VoiceCardData, Mood } from '../types';
import { db, ref, onValue, query, limitToLast, push } from '../services/firebase'; 

interface DisplayViewProps {
  onBack: () => void;
  onSwitchToInput: () => void;
}

type ViewMode = 'galaxy' | 'cloud' | 'table';

// --- Expanded Demo Data (Templates for Injection) ---
const DEMO_CARDS: VoiceCardData[] = [
  { id: 'npc1', name: 'Alex', title: '产品经理', summary: '负责一款社交App，寻找AIGC落地场景。', mood: Mood.Calm, timestamp: Date.now(), keywords: ['AIGC', '社交', '产品'] },
  { id: 'npc2', name: 'LiLi', title: '独立开发者', summary: '开发了一款自动记账插件，求推广资源。', mood: Mood.Energetic, timestamp: Date.now() - 10000, keywords: ['插件', '推广', '独立开发'] },
  { id: 'npc3', name: 'David', title: 'VC合伙人', summary: '看好出海方向，特别是中东市场的泛娱乐项目。', mood: Mood.Professional, timestamp: Date.now() - 20000, keywords: ['出海', '中东', '泛娱乐', '投资'] },
  { id: 'npc4', name: 'Sarah', title: '孵化器运营', summary: '提供免租工位，寻找优质早期AI团队入驻。', mood: Mood.Passionate, timestamp: Date.now() - 30000, keywords: ['孵化器', '场地', 'AI'] },
  { id: 'npc5', name: '老陈', title: '科技媒体', summary: '采编AIGC创业故事，寻求优质采访对象。', mood: Mood.Humorous, timestamp: Date.now() - 40000, keywords: ['AIGC', '媒体', '采访'] },
  { id: 'npc6', name: 'Emily', title: '政府招商', summary: '提供高新企业落户补贴政策，欢迎咨询。', mood: Mood.Professional, timestamp: Date.now() - 50000, keywords: ['政策', '补贴', '落户'] },
  { id: 'npc7', name: 'Mark', title: '市场总监', summary: '负责品牌出海营销，寻找海外KOL资源。', mood: Mood.Energetic, timestamp: Date.now() - 60000, keywords: ['出海', '营销', 'KOL'] },
  { id: 'npc8', name: 'Sophie', title: '私域专家', summary: '擅长从0到1搭建私域流量池，寻找SaaS工具。', mood: Mood.Calm, timestamp: Date.now() - 70000, keywords: ['私域', 'SaaS', '运营'] },
  { id: 'npc9', name: 'Jack', title: '云厂商销售', summary: '提供GPU算力租赁，初创企业有优惠补贴。', mood: Mood.Urgent, timestamp: Date.now() - 80000, keywords: ['算力', 'GPU', '服务商'] },
  { id: 'npc10', name: '王律师', title: '法务顾问', summary: '专注初创企业股权架构设计与期权激励。', mood: Mood.Professional, timestamp: Date.now() - 90000, keywords: ['股权', '法律', '期权'] },
];

const moodColors: Record<Mood, string> = {
  [Mood.Passionate]: 'from-rose-500 to-red-600 shadow-rose-500/50 ring-2 ring-rose-400/30',
  [Mood.Urgent]: 'from-orange-500 to-red-500 shadow-orange-600/50 ring-2 ring-orange-400/30',
  [Mood.Energetic]: 'from-amber-400 to-orange-500 shadow-amber-500/50 ring-2 ring-amber-300/30',
  [Mood.Humorous]: 'from-yellow-300 to-lime-400 shadow-yellow-400/50 text-gray-900 ring-2 ring-yellow-200/50',
  [Mood.Professional]: 'from-cyan-500 to-blue-600 shadow-cyan-500/50 ring-2 ring-cyan-400/30',
  [Mood.Calm]: 'from-violet-500 to-purple-600 shadow-violet-500/50 ring-2 ring-violet-400/30',
};

const moodSpeedMap: Record<Mood, number> = {
  [Mood.Passionate]: 3.5,
  [Mood.Urgent]: 3.0,
  [Mood.Energetic]: 2.0,
  [Mood.Humorous]: 1.5,
  [Mood.Professional]: 0.5,
  [Mood.Calm]: 0.2,
};

type NodeStatus = 'idle' | 'seeking' | 'orbiting' | 'cooldown';

interface PartnerHistory {
  id: string;
  disconnectTime: number;
}

interface MatchEvent {
  id: string; // unique event id
  nodeA: string;
  nodeB: string;
  reason: string;
  timestamp: number;
}

interface SimulationNode extends VoiceCardData {
  x: number;
  y: number;
  vx: number;
  vy: number;
  status: NodeStatus;
  partnerId?: string;
  orbitAngle: number;
  orbitCenter?: { x: number, y: number };
  cooldownUntil: number;
  size: number;
  recentPartners: PartnerHistory[];
  createdAtLocal: number; // For animation timing
}

const WORLD_WIDTH = 6000;
const WORLD_HEIGHT = 6000;
const NODE_RADIUS = 60; 

// --- Helper: Audio Effects ---
const playEntrySound = () => {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    // Sci-fi entry swipe
    osc.type = 'sine';
    osc.frequency.setValueAtTime(100, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.6);
    
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.1, ctx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch (e) {
    // ignore
  }
};

const calculateMatch = (n1: SimulationNode, n2: SimulationNode): { score: number, reason: string } => {
  let score = 0;
  let reasons: string[] = [];

  // 1. Title <-> Summary Matching (High Priority)
  if (n1.title && n2.summary && n2.summary.includes(n1.title)) {
    score += 10;
    reasons.push(`供需匹配: ${n2.name}正在找${n1.title}`);
  }
  else if (n2.title && n1.summary && n1.summary.includes(n2.title)) {
    score += 10;
    reasons.push(`供需匹配: ${n1.name}正在找${n2.title}`);
  }

  // 2. Keyword <-> Summary Matching (Medium Priority)
  if (score < 10) {
    const n1KeywordsInN2 = n1.keywords.find(k => n2.summary.includes(k));
    if (n1KeywordsInN2) {
      score += 5;
      reasons.push(`话题相关: ${n1KeywordsInN2}`);
    } else {
      const n2KeywordsInN1 = n2.keywords.find(k => n1.summary.includes(k));
      if (n2KeywordsInN1) {
        score += 5;
        reasons.push(`话题相关: ${n2KeywordsInN1}`);
      }
    }
  }

  // 3. Shared Tags (Base Priority)
  if (score < 5) {
    const commonTags = n1.keywords.filter(k => n2.keywords.includes(k));
    if (commonTags.length > 0) {
      score += commonTags.length * 2;
      reasons.push(`共同兴趣: ${commonTags[0]}`);
    }
  }

  return { score, reason: reasons[0] || "缘分匹配" };
};


const DisplayView: React.FC<DisplayViewProps> = ({ onBack, onSwitchToInput }) => {
  // --- Auth State ---
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState(false);

  const [mode, setMode] = useState<ViewMode>('galaxy');
  
  const [cloudCards, setCloudCards] = useState<VoiceCardData[]>([]);
  const initialLoadDoneRef = useRef(false);
  
  // Real-time Match Feed
  const [matches, setMatches] = useState<MatchEvent[]>([]);

  // Speech Queue
  const speechQueueRef = useRef<string[]>([]);
  const isSpeakingRef = useRef(false);

  // Active Clicked Node Audio
  const [playingNodeId, setPlayingNodeId] = useState<string | null>(null);
  const foregroundAudioRef = useRef<HTMLAudioElement | null>(null);

  // --- Physics State ---
  const nodesRef = useRef<SimulationNode[]>([]);
  const requestRef = useRef<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);
  
  // --- Viewport State (Pan & Zoom) ---
  const [pan, setPan] = useState({ x: -WORLD_WIDTH / 2 + window.innerWidth / 2, y: -WORLD_HEIGHT / 2 + window.innerHeight / 2 });
  const [zoom, setZoom] = useState(0.8);
  
  const isDragging = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  // 1. Fetch Firebase Data
  useEffect(() => {
    const checkinsRef = ref(db, 'checkins');
    const unsubscribe = onValue(checkinsRef, (snapshot) => {
      const data = snapshot.val() as any;
      const loaded: VoiceCardData[] = data 
        ? Object.entries(data).map(([key, value]) => {
            const item = value as VoiceCardData;
            return { 
              ...item, 
              id: item.id || key, 
              firebaseKey: key 
            };
          })
        : [];
      setCloudCards(loaded);
    });
    return () => unsubscribe();
  }, []);

  const cards = useMemo(() => {
    const allCards = [...cloudCards];
    allCards.sort((a, b) => b.timestamp - a.timestamp);
    return allCards;
  }, [cloudCards]);

  // 3. Sync Physics Nodes
  useEffect(() => {
      const currentNodesMap = new Map<string, SimulationNode>(
        nodesRef.current.map(n => [n.id, n])
      );
      
      let hasNew = false;
      const updatedNodes: SimulationNode[] = cards.map((c): SimulationNode => {
        const existing = currentNodesMap.get(c.id);
        if (existing) return existing; 
        
        // New Node detected
        hasNew = true;
        
        const speed = moodSpeedMap[c.mood] || 1.0;
        const centerX = (-pan.x + window.innerWidth / 2) / zoom;
        const centerY = (-pan.y + window.innerHeight / 2) / zoom;
        const isRecent = (Date.now() - c.timestamp) < 60000;
        let startX, startY;
        
        if (isRecent) {
           startX = centerX + (Math.random() - 0.5) * 300;
           startY = centerY + (Math.random() - 0.5) * 300;
        } else {
           startX = Math.random() * (WORLD_WIDTH - 1200) + 600;
           startY = Math.random() * (WORLD_HEIGHT - 1200) + 600;
        }

        return {
          ...c,
          x: startX,
          y: startY,
          vx: (Math.random() - 0.5) * speed,
          vy: (Math.random() - 0.5) * speed,
          status: 'idle',
          orbitAngle: 0,
          cooldownUntil: 0,
          size: 0, 
          keywords: c.keywords || [],
          recentPartners: [],
          createdAtLocal: Date.now()
        };
      });
      
      nodesRef.current = updatedNodes;

      // Play sound for new nodes (but skip initial bulk load)
      if (hasNew && initialLoadDoneRef.current && isAuthenticated) {
         playEntrySound();
      }

      if (updatedNodes.length > 0) {
        initialLoadDoneRef.current = true;
      }

  }, [cards, pan, zoom, isAuthenticated]);

  // TTS Queue Processor
  useEffect(() => {
    const interval = setInterval(() => {
        if (speechQueueRef.current.length > 0 && !isSpeakingRef.current && isAuthenticated) {
            isSpeakingRef.current = true;
            const text = speechQueueRef.current.shift();
            if (text) {
                const u = new SpeechSynthesisUtterance(text);
                u.lang = 'zh-CN';
                u.rate = 1.1;
                u.onend = () => {
                    isSpeakingRef.current = false;
                };
                u.onerror = () => {
                    isSpeakingRef.current = false;
                };
                window.speechSynthesis.speak(u);
            } else {
                isSpeakingRef.current = false;
            }
        }
    }, 500);
    return () => clearInterval(interval);
  }, [isAuthenticated]);


  // --- Central Audio Handler for Node Clicks ---
  const handleNodeClick = (node: SimulationNode) => {
    // 1. Clean up existing playback
    if (foregroundAudioRef.current) {
        foregroundAudioRef.current.pause();
        foregroundAudioRef.current = null;
    }
    
    // Toggle Off if clicking the same node
    if (playingNodeId === node.id) {
        setPlayingNodeId(null);
        // If it was TTS, cancel it.
        if (!node.audioBase64) {
             window.speechSynthesis.cancel();
             isSpeakingRef.current = false; // Reset lock to allow background queue
        }
        return;
    }

    setPlayingNodeId(node.id);

    if (node.audioBase64) {
        // --- REAL AUDIO ---
        // We DO NOT cancel the background speech. 
        // We allow the user recording to mix with the background ambient matchmaking sounds.
        const audio = new Audio(`data:${node.audioMimeType || 'audio/webm'};base64,${node.audioBase64}`);
        foregroundAudioRef.current = audio;
        audio.onended = () => setPlayingNodeId(null);
        audio.play();
    } else {
        // --- NPC TTS ---
        // For TTS, we MUST interrupt the background speech because browsers can't mix two TTS streams effectively.
        // Important: We reset isSpeakingRef logic so the background queue can recover after this.
        window.speechSynthesis.cancel();
        isSpeakingRef.current = true; // Lock queue temporarily for this high-priority message

        const text = `我是${node.name}，职位是${node.title}。${node.summary}`;
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'zh-CN';
        u.onend = () => {
            setPlayingNodeId(null);
            isSpeakingRef.current = false; // Unlock queue for background sounds
        };
        u.onerror = () => {
            setPlayingNodeId(null);
            isSpeakingRef.current = false; // Safety unlock
        };
        window.speechSynthesis.speak(u);
    }
  };


  // --- Physics Engine Loop ---
  useEffect(() => {
    const updatePhysics = () => {
      const now = Date.now();
      const nodes = nodesRef.current;
      const PARTNER_COOLDOWN_TIME = 30000;
      const COLLISION_RADIUS = NODE_RADIUS * 1.5; 

      // 0. Collision
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const n1 = nodes[i];
          const n2 = nodes[j];
          if (n1.status === 'orbiting' && n2.status === 'orbiting' && 
              n1.orbitCenter && n2.orbitCenter &&
              Math.abs(n1.orbitCenter.x - n2.orbitCenter.x) < 10 && 
              Math.abs(n1.orbitCenter.y - n2.orbitCenter.y) < 10) continue;

          const dx = n2.x - n1.x;
          const dy = n2.y - n1.y;
          const distSq = dx * dx + dy * dy;
          const minDist = COLLISION_RADIUS * 2; 

          if (distSq < minDist * minDist && distSq > 0) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minDist - dist) / 2;
            n1.x -= overlap * nx; n1.y -= overlap * ny;
            n2.x += overlap * nx; n2.y += overlap * ny;
            const rvx = n2.vx - n1.vx; const rvy = n2.vy - n1.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal > 0) continue;
            const jVal = -(2.0) * velAlongNormal / 2;
            const impulseX = jVal * nx; const impulseY = jVal * ny;
            n1.vx -= impulseX; n1.vy -= impulseY;
            n2.vx += impulseX; n2.vy += impulseY;
          }
        }
      }

      // 1. Clustering Logic
      for (let i = 0; i < nodes.length; i++) {
        const n1 = nodes[i];
        n1.recentPartners = n1.recentPartners.filter(p => now - p.disconnectTime < PARTNER_COOLDOWN_TIME);

        if (n1.status !== 'idle' || now < n1.cooldownUntil) continue;

        let bestPartner: SimulationNode | null = null;
        let bestReason = "";
        let maxScore = 0;

        for (let j = 0; j < nodes.length; j++) {
          if (i === j) continue;
          const n2 = nodes[j];
          if (n2.status !== 'idle' || now < n2.cooldownUntil) continue;

          if (n1.recentPartners.some(p => p.id === n2.id) || n2.recentPartners.some(p => p.id === n1.id)) continue;

          const dx = n1.x - n2.x;
          const dy = n1.y - n2.y;
          const distSq = dx*dx + dy*dy;
          if (distSq > 1000 * 1000) continue; 

          const match = calculateMatch(n1, n2);
          
          if (match.score > 0 && match.score > maxScore) {
             maxScore = match.score;
             bestPartner = n2;
             bestReason = match.reason;
          }
        }

        if (bestPartner && bestPartner.status === 'idle') {
            const n2 = bestPartner;
            const midX = (n1.x + n2.x) / 2;
            const midY = (n1.y + n2.y) / 2;
            
            n1.status = 'seeking';
            n2.status = 'seeking'; 
            n1.partnerId = n2.id;
            n2.partnerId = n1.id;
            n1.orbitCenter = { x: midX, y: midY };
            n2.orbitCenter = { x: midX, y: midY };

            // Add to Match Feed
            const newMatch: MatchEvent = {
              id: `${n1.id}-${n2.id}-${Date.now()}`,
              nodeA: n1.name,
              nodeB: n2.name,
              reason: bestReason,
              timestamp: Date.now()
            };
            setMatches(prev => [newMatch, ...prev].slice(0, 50));

            // Queue Audio
            speechQueueRef.current.push(`${n1.name} 匹配 ${n2.name}`);
        }
      }

      // 2. Movement Logic
      nodes.forEach(n => {
        if (n.size < 1) n.size += 0.05;

        if (n.status === 'idle' || n.status === 'cooldown') {
          if (Math.random() < 0.01) {
              const speed = moodSpeedMap[n.mood] || 1.0;
              const currentAngle = Math.atan2(n.vy, n.vx);
              const newAngle = currentAngle + (Math.random() - 0.5) * 2.0; 
              n.vx = Math.cos(newAngle) * speed * (0.5 + Math.random());
              n.vy = Math.sin(newAngle) * speed * (0.5 + Math.random());
          }
          n.x += n.vx; n.y += n.vy;
          if (n.x < NODE_RADIUS) { n.x = NODE_RADIUS; n.vx *= -1; }
          if (n.x > WORLD_WIDTH - NODE_RADIUS) { n.x = WORLD_WIDTH - NODE_RADIUS; n.vx *= -1; }
          if (n.y < NODE_RADIUS) { n.y = NODE_RADIUS; n.vy *= -1; }
          if (n.y > WORLD_HEIGHT - NODE_RADIUS) { n.y = WORLD_HEIGHT - NODE_RADIUS; n.vy *= -1; }

          if (n.status === 'cooldown' && now > n.cooldownUntil) {
            n.status = 'idle';
          }
        } 
        else if (n.status === 'seeking' && n.orbitCenter) {
          const dx = n.orbitCenter.x - n.x;
          const dy = n.orbitCenter.y - n.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          
          if (dist < 150) {
            n.status = 'orbiting';
            n.orbitAngle = Math.atan2(n.y - n.orbitCenter.y, n.x - n.orbitCenter.x);
            setTimeout(() => {
              const disconnectTime = Date.now();
              const speed = moodSpeedMap[n.mood] || 1.0;
              
              if (n.partnerId) {
                 const partner = nodes.find(p => p.id === n.partnerId);
                 if (partner) {
                    const pSpeed = moodSpeedMap[partner.mood] || 1.0;
                    partner.status = 'cooldown';
                    partner.cooldownUntil = Date.now() + 5000;
                    partner.recentPartners.push({ id: n.id, disconnectTime });
                    partner.vx = (Math.random() - 0.5) * 5 * pSpeed; 
                    partner.vy = (Math.random() - 0.5) * 5 * pSpeed;
                    partner.partnerId = undefined;
                    partner.orbitCenter = undefined;
                 }
              }

              n.status = 'cooldown';
              n.cooldownUntil = Date.now() + 5000;
              if (n.partnerId) n.recentPartners.push({ id: n.partnerId, disconnectTime });
              n.vx = (Math.random() - 0.5) * 5 * speed;
              n.vy = (Math.random() - 0.5) * 5 * speed;
              n.partnerId = undefined;
              n.orbitCenter = undefined;

            }, 8000); 
          } else {
            n.x += dx * 0.04; 
            n.y += dy * 0.04;
          }
        }
        else if (n.status === 'orbiting' && n.orbitCenter) {
          n.orbitAngle += 0.02; 
          const radius = 100;
          n.x = n.orbitCenter.x + Math.cos(n.orbitAngle) * radius;
          n.y = n.orbitCenter.y + Math.sin(n.orbitAngle) * radius;
        }

        const el = document.getElementById(`sphere-${n.id}`);
        if (el) {
          el.style.transform = `translate(${n.x}px, ${n.y}px) scale(${n.size})`;
          
          // Line update for connections
          const line = document.getElementById(`line-${n.id}`);
          if (n.partnerId && (n.status === 'seeking' || n.status === 'orbiting')) {
             const partner = nodes.find(p => p.id === n.partnerId);
             if (partner && line) {
               const dx = partner.x - n.x;
               const dy = partner.y - n.y;
               const length = Math.sqrt(dx*dx + dy*dy);
               const angle = Math.atan2(dy, dx) * 180 / Math.PI;
               line.style.width = `${length}px`;
               line.style.transform = `rotate(${angle}deg)`;
               
               // --- VISUAL UPDATE: Dashed Lines & Z-Index logic managed in styling below ---
               // We change opacity here dynamically
               line.style.opacity = n.status === 'orbiting' ? '0.8' : '0.4';
               // Dashed line via border-bottom
               line.style.borderBottom = '2px dashed rgba(129, 140, 248, 0.5)'; // indigo-400 with opacity
               line.style.background = 'none'; // Clear old gradient
             }
          } else if (line) {
             line.style.opacity = '0';
          }
        }
      });
      requestRef.current = requestAnimationFrame(updatePhysics);
    };

    if (mode === 'galaxy' && isAuthenticated) {
      requestRef.current = requestAnimationFrame(updatePhysics);
    }
    return () => cancelAnimationFrame(requestRef.current);
  }, [mode, isAuthenticated]);

  // --- Handlers ---
  const handleWheel = (e: React.WheelEvent) => {
    if (mode !== 'galaxy') return;
    const zoomSpeed = 0.001;
    const newZoom = Math.min(3, Math.max(0.1, zoom - e.deltaY * zoomSpeed));
    setZoom(newZoom);
  };
  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).id === 'galaxy-canvas') {
      isDragging.current = true;
      lastMouse.current = { x: e.clientX, y: e.clientY };
      if (containerRef.current) containerRef.current.style.cursor = 'grabbing';
    }
  };
  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging.current) return;
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
    lastMouse.current = { x: e.clientX, y: e.clientY };
  };
  const handlePointerUp = () => {
    isDragging.current = false;
    if (containerRef.current) containerRef.current.style.cursor = 'grab';
  };
  const handleRadarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const ratioX = clickX / rect.width;
    const ratioY = clickY / rect.height;
    const targetWorldX = ratioX * WORLD_WIDTH;
    const targetWorldY = ratioY * WORLD_HEIGHT;
    const newPanX = (window.innerWidth / 2) - (targetWorldX * zoom);
    const newPanY = (window.innerHeight / 2) - (targetWorldY * zoom);
    setPan({ x: newPanX, y: newPanY });
  };

  const handleLogin = () => {
    if (passwordInput === "VoiceCheckin") {
        setIsAuthenticated(true);
    } else {
        setAuthError(true);
        setTimeout(() => setAuthError(false), 2000);
    }
  };

  if (!isAuthenticated) {
    return (
        <div className="h-screen w-screen bg-galaxy-pattern flex items-center justify-center relative overflow-hidden">
             {/* Background Effects */}
             <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] bg-blue-600/20 rounded-full blur-[120px] animate-pulse"></div>
             <div className="absolute bottom-[-20%] right-[-10%] w-[600px] h-[600px] bg-purple-600/20 rounded-full blur-[120px] animate-pulse"></div>
             
             <div className="relative z-10 p-8 bg-black/40 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl w-full max-w-md text-center">
                 <h2 className="text-3xl font-black text-white mb-2">大屏安全验证</h2>
                 <p className="text-gray-400 text-sm mb-6">请输入活动大屏访问密码</p>
                 
                 <input 
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                    placeholder="Password"
                    className="w-full bg-white/5 border border-white/20 rounded-xl px-4 py-3 text-white placeholder:text-white/30 text-center text-lg mb-4 focus:outline-none focus:border-blue-400 focus:bg-white/10 transition-all"
                 />
                 
                 <button 
                    onClick={handleLogin}
                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold py-3 rounded-xl hover:scale-[1.02] active:scale-[0.98] transition-all shadow-lg shadow-blue-900/40"
                 >
                    进入星系
                 </button>

                 {authError && <p className="text-red-400 text-sm font-bold mt-4 animate-bounce">❌ 密码错误</p>}

                 <button onClick={onBack} className="mt-6 text-gray-500 text-sm hover:text-white transition-colors">
                    返回首页
                 </button>
             </div>
        </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-galaxy-pattern relative overflow-hidden text-white font-sans flex flex-col select-none">
      {/* Header */}
      <div className="z-50 px-6 py-4 flex justify-between items-center bg-gradient-to-b from-gray-900/80 via-gray-900/50 to-transparent pointer-events-none border-b border-white/5">
        <div className="pointer-events-auto flex flex-col">
          <h1 className="text-3xl font-black tracking-tighter drop-shadow-lg text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400 italic">
            VoiceCheckin <span className="text-white not-italic text-lg font-normal tracking-normal border-l border-white/20 pl-3 ml-2">现场签到大屏</span>
          </h1>
          <p className="text-blue-200/70 text-xs mt-0.5 font-mono">LIVE PLANETS: {nodesRef.current.length} | SYSTEM: ONLINE</p>
        </div>

        {/* Top Nav Buttons */}
        <div className="pointer-events-auto flex items-center bg-white/5 backdrop-blur-md rounded-full border border-white/10 p-1 shadow-2xl">
            <NavButton active={mode === 'galaxy'} onClick={() => setMode('galaxy')} icon="🌌" label="星系视图" />
            <div className="w-px h-6 bg-white/10 mx-1"></div>
            <NavButton active={mode === 'cloud'} onClick={() => setMode('cloud')} icon="☁️" label="热门话题" />
            <div className="w-px h-6 bg-white/10 mx-1"></div>
            <NavButton active={mode === 'table'} onClick={() => setMode('table')} icon="📊" label="签到列表" />
        </div>

        <div className="flex gap-2 pointer-events-auto">
           <button 
            onClick={onSwitchToInput}
            className="bg-blue-600 hover:bg-blue-500 backdrop-blur-md shadow-lg shadow-blue-900/30 px-4 py-2 rounded-full text-sm font-bold transition-all flex items-center gap-2"
          >
            <span>🎙️</span> 我要签到
          </button>
          <button 
            onClick={onBack}
            className="bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 px-4 py-2 rounded-full text-sm font-medium transition-all"
          >
            退出
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 relative overflow-hidden" ref={containerRef}>
        
        {/* QR Code Widget - Global for DisplayView (MOVED TO TOP LEFT BELOW LOGO) */}
        <div className="absolute top-6 left-6 z-50 flex flex-col items-center p-3 bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl animate-pop-in group hover:scale-105 transition-transform origin-top-left pointer-events-auto">
            <div className="bg-white p-1.5 rounded-xl shadow-[0_0_15px_rgba(255,255,255,0.2)]">
                <img 
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(window.location.href)}&bgcolor=ffffff`} 
                    alt="Scan to Join" 
                    className="w-20 h-20 md:w-28 md:h-28 object-contain" 
                />
            </div>
            <div className="mt-2 text-[10px] md:text-xs font-black text-blue-200 uppercase tracking-widest flex items-center gap-1 opacity-80 group-hover:opacity-100">
                <span>📱</span> 扫码加入
            </div>
        </div>

        {/* INFINITE GALAXY CANVAS */}
        {mode === 'galaxy' && (
          <div 
            id="galaxy-canvas"
            className="absolute inset-0 cursor-grab active:cursor-grabbing touch-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onWheel={handleWheel}
          >
            {/* Transform Layer */}
            <div 
              className="absolute top-0 left-0 w-full h-full will-change-transform origin-top-left"
              style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
            >
              {/* World Grid Hint */}
              <div className="absolute inset-0 border-2 border-dashed border-blue-500/10 pointer-events-none rounded-3xl" style={{ width: WORLD_WIDTH, height: WORLD_HEIGHT }}></div>

              {nodesRef.current.map((node) => (
                <div 
                  key={node.id} 
                  id={`sphere-${node.id}`}
                  className="absolute top-0 left-0 w-0 h-0 flex items-center justify-center will-change-transform"
                >
                  <SphereContent 
                    node={node} 
                    zoom={zoom} 
                    isPlaying={playingNodeId === node.id}
                    onToggle={() => handleNodeClick(node)}
                  />
                  {/* Connection Line - Set to z-[-1] to be behind sphere, and no-events */}
                  <div 
                    id={`line-${node.id}`}
                    className="absolute left-0 top-0 h-[2px] origin-left transition-opacity duration-300 opacity-0 pointer-events-none -z-10"
                  ></div>
                </div>
              ))}
            </div>
            
            {/* --- MATCH FEED (Above Radar) --- */}
            <div 
                onWheel={(e) => e.stopPropagation()} // STOP GALAXY SCROLLING
                className="absolute bottom-64 right-8 w-64 max-h-[60vh] overflow-y-auto flex flex-col gap-2 pointer-events-auto z-40 pr-2 pb-4 scrollbar-hide mask-gradient"
            >
                {matches.map((m) => (
                    <div key={m.id} className="bg-black/40 backdrop-blur-md border border-white/10 rounded-lg p-3 shadow-lg animate-pop-in border-l-4 border-l-blue-500 shrink-0">
                        <div className="flex justify-between items-center mb-1">
                            <span className="text-[10px] text-blue-300 font-bold uppercase tracking-wider">New Match!</span>
                            <span className="text-[10px] text-gray-500">{new Date(m.timestamp).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'})}</span>
                        </div>
                        <div className="text-sm font-bold text-white flex items-center gap-1">
                            {m.nodeA} <span className="text-gray-400 text-[10px]">↔</span> {m.nodeB}
                        </div>
                        <div className="text-xs text-green-300 mt-1 truncate">
                             ✨ {m.reason}
                        </div>
                    </div>
                ))}
            </div>

            {/* --- DASHBOARD (Radar + Zoom) --- */}
            <div className="absolute bottom-8 right-8 flex flex-row items-end gap-4 pointer-events-auto z-50">
                {/* Zoom Controls */}
                <div className="flex flex-col gap-2 mb-2">
                    <button 
                        onClick={() => setZoom(z => Math.min(3, z + 0.2))}
                        className="w-10 h-10 bg-black/40 backdrop-blur text-white rounded-full flex items-center justify-center border border-white/10 hover:bg-white/10 active:scale-95 transition-all text-xl"
                        title="Zoom In"
                    >
                        +
                    </button>
                    <button 
                        onClick={() => { setZoom(0.8); setPan({x: -WORLD_WIDTH/2 + window.innerWidth/2, y: -WORLD_HEIGHT/2 + window.innerHeight/2}); }}
                        className="w-10 h-10 bg-black/40 backdrop-blur text-white rounded-full flex items-center justify-center border border-white/10 hover:bg-white/10 active:scale-95 transition-all text-xs font-bold"
                        title="Reset View"
                    >
                        R
                    </button>
                    <button 
                        onClick={() => setZoom(z => Math.max(0.1, z - 0.2))}
                        className="w-10 h-10 bg-black/40 backdrop-blur text-white rounded-full flex items-center justify-center border border-white/10 hover:bg-white/10 active:scale-95 transition-all text-xl"
                        title="Zoom Out"
                    >
                        -
                    </button>
                </div>
                {/* Radar Map */}
                <div 
                    className="w-48 h-48 bg-black/60 border border-white/10 rounded-full overflow-hidden backdrop-blur-md shadow-2xl relative cursor-crosshair group hover:border-blue-400/30 transition-colors"
                    onClick={handleRadarClick}
                    title="Click to jump"
                >
                    <div className="absolute inset-0 rounded-full border border-blue-500/10 opacity-50 scale-50"></div>
                    <div className="absolute top-1/2 left-0 right-0 h-[1px] bg-blue-500/20"></div>
                    <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-blue-500/20"></div>
                    <div className="relative w-full h-full pointer-events-none">
                        {nodesRef.current.map(n => (
                            <div 
                                key={`mini-${n.id}`} 
                                className={`absolute w-1.5 h-1.5 rounded-full ${n.status === 'seeking' || n.status === 'orbiting' ? 'bg-pink-400 scale-125' : 'bg-blue-400'}`}
                                style={{ 
                                    left: `${(n.x / WORLD_WIDTH) * 100}%`, 
                                    top: `${(n.y / WORLD_HEIGHT) * 100}%` 
                                }} 
                            />
                        ))}
                        <div 
                            className="absolute border border-yellow-400/80 bg-yellow-400/10 transition-all duration-75 shadow-[0_0_10px_rgba(250,204,21,0.3)]"
                            style={{
                                left: `${((-pan.x / zoom) / WORLD_WIDTH) * 100}%`,
                                top: `${((-pan.y / zoom) / WORLD_HEIGHT) * 100}%`,
                                width: `${((window.innerWidth / zoom) / WORLD_WIDTH) * 100}%`,
                                height: `${((window.innerHeight / zoom) / WORLD_HEIGHT) * 100}%`
                            }}
                        ></div>
                    </div>
                </div>
            </div>
          </div>
        )}

        {mode === 'cloud' && (
          <div className="absolute inset-0 overflow-hidden flex flex-col items-center justify-center bg-black/80 backdrop-blur-md z-20">
             <TagCloudView cards={cards} />
          </div>
        )}

        {mode === 'table' && (
          <div className="absolute inset-0 overflow-y-auto p-8 pt-0 bg-black/80 backdrop-blur-md z-20 flex flex-col items-center">
             <TableView 
               cards={cards} 
             />
          </div>
        )}
      </div>
    </div>
  );
};

const NavButton: React.FC<{ active: boolean; onClick: () => void; icon: string; label: string }> = ({ active, onClick, icon, label }) => (
  <button
    onClick={onClick}
    className={`
      px-4 py-1.5 rounded-full flex items-center gap-2 text-sm font-bold transition-all duration-200
      ${active ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-indigo-900/50' : 'hover:bg-white/10 text-gray-400 hover:text-white'}
    `}
  >
    <span className="text-base">{icon}</span>
    <span>{label}</span>
  </button>
);

// --- Sphere Component ---
interface SphereProps {
    node: SimulationNode; 
    zoom: number; 
    isPlaying: boolean; 
    onToggle: () => void;
}

const SphereContent: React.FC<SphereProps> = ({ node, zoom, isPlaying, onToggle }) => {
  const [isHovered, setIsHovered] = useState(false);

  const colorClass = moodColors[node.mood] || moodColors[Mood.Professional];
  const isDarkText = node.mood === Mood.Humorous;
  const inverseScale = 1 / zoom; 
  
  // Animation for new entries
  const isNew = (Date.now() - (node.createdAtLocal || 0)) < 3000;
  
  // Animation for matching state
  const isMatching = node.status === 'seeking' || node.status === 'orbiting';

  return (
    <div 
      className="relative group z-10"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div 
         onClick={(e) => { e.stopPropagation(); onToggle(); }}
         className={`
            relative flex flex-col items-center justify-center text-center cursor-pointer
            w-32 h-32 md:w-40 md:h-40 rounded-full
            bg-gradient-to-br ${colorClass}
            shadow-[0_0_50px_rgba(0,0,0,0.3)]
            group-hover:scale-110 group-hover:shadow-[0_0_80px_rgba(255,255,255,0.4)]
            transition-transform duration-300
            backdrop-blur-sm border border-white/20
            ${isNew ? 'animate-pop-in shadow-[0_0_80px_rgba(255,255,255,0.8)]' : ''}
      `}>
         {/* Radiation Pulse (Replaces Pink Ring) - Enhanced Animation */}
         {isMatching && (
           <>
             <div className="absolute inset-[-40px] rounded-full border-2 border-pink-500/40 animate-ping opacity-60 pointer-events-none" style={{animationDuration: '2s'}}></div>
             <div className="absolute inset-[-20px] rounded-full border border-blue-400/50 animate-ping opacity-80 pointer-events-none" style={{animationDelay: '0.5s'}}></div>
           </>
         )}
         
         {node.status === 'orbiting' && (
           <div className="absolute inset-[-10px] border-2 border-white/30 rounded-full animate-spin-slow pointer-events-none border-dashed"></div>
         )}
         
        <div className="absolute top-4 left-6 w-8 h-4 bg-white/30 rounded-full blur-md rotate-[-20deg]"></div>
        
        <div className={`px-2 pointer-events-none ${isDarkText ? 'text-gray-900' : 'text-white'}`}>
          <div className="text-xl font-black truncate leading-tight drop-shadow-md">{node.name}</div>
          <div className="text-xs uppercase tracking-wide opacity-80 mt-1 truncate max-w-[100px] mx-auto font-bold">{node.title}</div>
        </div>
        <div className={`absolute inset-0 flex items-center justify-center rounded-full transition-opacity duration-300 ${isPlaying ? 'bg-black/10' : 'opacity-0 group-hover:opacity-100 bg-black/10'}`}></div>
      </div>

      <div 
        className={`
          absolute left-1/2 -translate-x-1/2 w-72
          bg-white/10 backdrop-blur-xl border border-white/20 text-white
          p-5 rounded-2xl shadow-2xl z-50
          transition-all duration-300 origin-bottom pb-5
          ${isHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}
        `}
        style={{
           bottom: '85%', 
           transform: `translateX(-50%) scale(${Math.max(0.5, inverseScale)})`
        }}
      >
        <div className="absolute bottom-[-8px] left-1/2 -translate-x-1/2 w-4 h-4 bg-white/10 backdrop-blur-xl border-l border-b border-white/20 -rotate-45"></div>
        <p className="text-sm leading-relaxed text-gray-100 mb-3 text-center font-medium">“{node.summary}”</p>
        <div className="flex flex-wrap justify-center gap-2 mb-4">
          {node.keywords?.slice(0,3).map((k, i) => (
              <span key={i} className="text-[10px] font-bold px-2 py-0.5 bg-black/20 rounded-full text-blue-200 border border-blue-400/20">{k}</span>
          ))}
        </div>
        <div className="flex justify-center items-center pt-3 border-t border-white/10">
           <button 
             onClick={(e) => { e.stopPropagation(); onToggle(); }}
             className={`
                 flex items-center gap-2 px-6 py-2 rounded-full transition-all shadow-lg font-bold text-sm
                 ${isPlaying 
                    ? 'bg-rose-500 text-white animate-pulse shadow-rose-500/50' 
                    : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:scale-105 shadow-blue-500/30'}
             `}
           >
             <span>{isPlaying ? '⏸ 停止广播' : '▶ 播放信号'}</span>
           </button>
        </div>
      </div>
    </div>
  );
};

// --- Updated Tag Cloud View: Organic Spiral Layout ---
const TagCloudView: React.FC<{ cards: VoiceCardData[] }> = ({ cards }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [cloudWords, setCloudWords] = useState<any[]>([]);

  // Calculate Topics (Enhanced to 10 items)
  const trendingTopics = useMemo(() => {
    const tagCounts: Record<string, number> = {};
    cards.forEach(card => card.keywords?.forEach(k => {
      if (k.length > 1) tagCounts[k] = (tagCounts[k] || 0) + 1;
    }));
    const sortedTags = Object.entries(tagCounts).sort(([,a], [,b]) => b - a);
    const topTags = sortedTags.map(t => t[0]);

    const topics: string[] = [];
    
    // 1. Cross-over topics
    if (topTags.length >= 2) {
        for(let i=0; i<Math.min(3, topTags.length-1); i++) {
             topics.push(`🔥 ${topTags[i]} + ${topTags[i+1]} 的跨界融合机会`);
        }
    }
    
    // 2. Specific domain topics
    topTags.slice(0, 5).forEach(tag => {
        topics.push(`💡 如何在 ${tag} 赛道寻找新增长点？`);
    });

    // 3. Resource matching topics
    topTags.slice(0, 4).forEach(tag => {
        topics.push(`🤝 现场 ${tag} 资源正在寻找合伙人`);
    });

    // Fallback if not enough data
    if (topics.length < 10) {
        topics.push("🚀 2025年行业发展趋势预测");
        topics.push("🌱 早期创业者的融资困境破局");
        topics.push("🤖 AIGC在垂直领域的落地实践");
    }

    return topics.slice(0, 10);
  }, [cards]);

  // Spiral Layout Algorithm
  useEffect(() => {
    if (!containerRef.current) return;
    
    const tagCounts: Record<string, number> = {};
    cards.forEach(card => card.keywords?.forEach(k => {
      if (k.length > 1) tagCounts[k] = (tagCounts[k] || 0) + 1;
    }));
    // Take top 60 tags
    const sortedTags = Object.entries(tagCounts).sort(([,a], [,b]) => b - a).slice(0, 60);
    if (sortedTags.length === 0) return;

    const words: any[] = [];
    const maxCount = sortedTags[0][1];
    const minCount = sortedTags[sortedTags.length - 1][1];
    
    // Canvas for Text Metrics
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const placedRects: any[] = [];
    const centerX = containerRef.current.clientWidth / 2;
    const centerY = containerRef.current.clientHeight / 2;

    const colors = [
        '#60A5FA', // blue-400
        '#818CF8', // indigo-400
        '#A78BFA', // purple-400
        '#F472B6', // pink-400
        '#FB7185', // rose-400
        '#22D3EE', // cyan-400
        '#34D399', // emerald-400
        '#FBBF24'  // amber-400
    ];

    for (const [text, count] of sortedTags) {
       // Scale font size: 12px to 48px base
       const scale = maxCount === minCount ? 1 : (count - minCount) / (maxCount - minCount);
       const fontSize = 16 + (scale * 60); 
       
       ctx.font = `900 ${fontSize}px sans-serif`;
       const metrics = ctx.measureText(text);
       const textWidth = metrics.width;
       const textHeight = fontSize * 0.8; // Tight bounding box

       const isVertical = Math.random() > 0.8 && text.length < 4;
       const w = isVertical ? textHeight : textWidth;
       const h = isVertical ? textWidth : textHeight;

       // Spiral
       let angle = 0;
       let radius = 0;
       let step = 0.5; // angle step
       let placed = false;
       const maxIter = 1000;

       for (let i = 0; i < maxIter; i++) {
          const x = centerX + radius * Math.cos(angle);
          const y = centerY + radius * Math.sin(angle);
          
          const rect = { left: x - w/2, right: x + w/2, top: y - h/2, bottom: y + h/2 };
          
          // Collision Check
          let collision = false;
          for (const pr of placedRects) {
             // Add slight padding to avoid total overlap
             if (!(rect.right < pr.left - 5 || 
                   rect.left > pr.right + 5 || 
                   rect.bottom < pr.top - 5 || 
                   rect.top > pr.bottom + 5)) {
                collision = true;
                break;
             }
          }

          if (!collision) {
             placedRects.push(rect);
             words.push({
                text,
                style: {
                   left: x,
                   top: y,
                   fontSize: `${fontSize}px`,
                   color: colors[Math.floor(Math.random() * colors.length)],
                   transform: `translate(-50%, -50%) rotate(${isVertical ? 90 : 0}deg)`,
                   opacity: 0.6 + (scale * 0.4)
                }
             });
             placed = true;
             break;
          }
          
          angle += step;
          radius += 3; // spacing
       }
    }
    setCloudWords(words);

  }, [cards]);

  return (
    <div className="w-full h-full flex flex-row">
       {/* Cloud Canvas */}
       <div className="flex-1 relative overflow-hidden" ref={containerRef}>
          {cloudWords.map((word, i) => (
              <span 
                key={i}
                className="absolute font-black leading-none whitespace-nowrap drop-shadow-[0_0_10px_rgba(0,0,0,0.5)] transition-colors hover:text-white hover:z-50 hover:scale-110 cursor-default select-none"
                style={{
                    ...word.style,
                }}
              >
                  {word.text}
              </span>
          ))}
          <div className="absolute top-4 left-6 text-2xl font-black text-white/10 uppercase tracking-widest pointer-events-none">
             Word Galaxy
          </div>
       </div>

       {/* Right Panel: Topics - UPDATED: Scrollable & 10 items */}
       <div className="w-96 h-full border-l border-white/10 bg-black/40 p-6 flex flex-col gap-6 backdrop-blur-md overflow-hidden">
           <h3 className="text-lg font-bold text-blue-200 flex items-center gap-2 shrink-0">
              <span>⚡</span> 热门话题生成
           </h3>
           <div className="space-y-3 overflow-y-auto pr-2 scrollbar-thin">
               {trendingTopics.map((topic, i) => (
                 <div key={i} className="group cursor-pointer p-4 rounded-xl bg-white/5 border border-white/5 hover:bg-blue-600/20 hover:border-blue-500/30 transition-all">
                    <div className="text-[10px] text-gray-400 font-mono mb-1 uppercase tracking-wider">
                       Trending #{i+1}
                    </div>
                    <div className="text-sm font-bold text-white leading-tight">
                       {topic}
                    </div>
                 </div>
               ))}
           </div>
           <div className="mt-auto text-xs text-gray-500 text-center shrink-0 pt-4">
              Real-time analysis active
           </div>
       </div>
    </div>
  );
};

const TableView: React.FC<{ 
    cards: VoiceCardData[]; 
}> = ({ cards }) => {
  const [isPlayingId, setIsPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const handleAddNPC = async () => {
    const randomNPC = DEMO_CARDS[Math.floor(Math.random() * DEMO_CARDS.length)];
    const newNPC = { ...randomNPC, id: Date.now().toString(), timestamp: Date.now() };
    try {
        await push(ref(db, 'checkins'), newNPC);
    } catch (e: any) {
        console.error("Add NPC failed", e);
    }
  };

  const toggleAudio = (card: VoiceCardData) => {
    if (isPlayingId === card.id) {
        audioRef.current?.pause();
        setIsPlayingId(null);
        return;
    }

    if (audioRef.current) {
        audioRef.current.pause();
    }

    if (card.audioBase64) {
        audioRef.current = new Audio(`data:${card.audioMimeType || 'audio/webm'};base64,${card.audioBase64}`);
        audioRef.current.onended = () => setIsPlayingId(null);
        audioRef.current.play();
        setIsPlayingId(card.id);
    } else {
        // NPC TTS
        window.speechSynthesis.cancel();
        const text = `我是${card.name}，职位是${card.title}。${card.summary}`;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-CN';
        utterance.onend = () => setIsPlayingId(null);
        window.speechSynthesis.speak(utterance);
        setIsPlayingId(card.id);
    }
  };

  return (
    <div className="w-full max-w-6xl mt-20 flex flex-col gap-4">
        {/* Toolbar */}
        <div className="flex justify-end items-center bg-white/5 backdrop-blur-md p-4 rounded-2xl border border-white/10">
            <div className="flex gap-3">
                 <button 
                    onClick={handleAddNPC}
                    className="px-4 py-2 bg-blue-600/30 hover:bg-blue-600/50 text-blue-200 text-sm font-bold rounded-lg border border-blue-500/30 transition-all flex items-center gap-2"
                 >
                    <span>🤖</span> 注入测试数据 (NPC)
                 </button>
            </div>
        </div>

        <div className="bg-white/5 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                <thead className="bg-black/40 text-blue-200 uppercase text-xs font-bold">
                    <tr>
                    <th className="px-6 py-4 w-16">序号</th>
                    <th className="px-6 py-4">时间</th>
                    <th className="px-6 py-4">姓名</th>
                    <th className="px-6 py-4">职位</th>
                    <th className="px-6 py-4 w-1/4">核心诉求</th>
                    <th className="px-6 py-4 text-center">状态 (点击播放)</th>
                    <th className="px-6 py-4">标签</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-sm">
                    {cards.length === 0 ? (
                        <tr>
                            <td colSpan={7} className="px-6 py-12 text-center text-gray-400 italic">
                                暂无数据，请点击右上角“注入测试数据”或进行语音签到
                            </td>
                        </tr>
                    ) : (
                        cards.map((card, index) => {
                       return (
                        <tr 
                            key={card.id} 
                            className="hover:bg-white/5 transition-colors"
                        >
                            <td className="px-6 py-4 font-mono text-gray-500">
                                {cards.length - index}
                            </td>
                            <td className="px-6 py-4 text-gray-400 whitespace-nowrap font-mono">
                                {new Date(card.timestamp).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}
                            </td>
                            <td className="px-6 py-4 font-bold text-white text-lg">{card.name}</td>
                            <td className="px-6 py-4 text-blue-300 font-medium">{card.title}</td>
                            <td className="px-6 py-4 text-gray-300" title={card.summary}>{card.summary}</td>
                            <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <button 
                                    onClick={() => toggleAudio(card)}
                                    className={`
                                        px-3 py-1.5 rounded-full text-xs font-bold uppercase transition-all border border-white/20
                                        flex items-center justify-center gap-2 mx-auto w-28
                                        ${isPlayingId === card.id 
                                            ? 'bg-green-500 text-white shadow-[0_0_15px_rgba(34,197,94,0.6)] animate-pulse' 
                                            : 'bg-white/5 hover:bg-white/10'}
                                    `}
                                >
                                    {isPlayingId === card.id ? (
                                        <><span>🔊</span> 播放中</>
                                    ) : (
                                        <><span>{card.mood === Mood.Passionate ? '🔥' : card.mood === Mood.Calm ? '🧊' : '✨'}</span> {card.mood}</>
                                    )}
                                </button>
                            </td>
                            <td className="px-6 py-4">
                                <div className="flex gap-1.5 flex-wrap">
                                    {card.keywords?.map(k => (
                                    <span key={k} className="text-[10px] px-2 py-1 bg-blue-500/20 rounded-md text-blue-200 border border-blue-400/10 whitespace-nowrap">{k}</span>
                                    ))}
                                </div>
                            </td>
                        </tr>
                    )})
                  )}
                </tbody>
                </table>
            </div>
        </div>
    </div>
  );
};

export default DisplayView;