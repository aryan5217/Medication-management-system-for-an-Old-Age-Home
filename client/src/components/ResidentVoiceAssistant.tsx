import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Mic,
  MicOff,
  Phone,
  Send,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../api/client';
import { ResidentSosResponse } from '../types';
import { Button } from './ui/Button';
import { HairlineVoiceCompanionOrb, VoiceOrbState } from './HairlineVoiceCompanionOrb';

interface ChatMessage {
  id: string;
  sender: 'resident' | 'assistant';
  text: string;
  mode?: 'gemini' | 'rule_fallback' | 'safety_refusal' | 'deterministic_sos';
  channel?: 'text' | 'voice';
}

interface ResidentVoiceAssistantProps {
  residentFirstName: string;
  onEmergencyTriggered?: (sos: ResidentSosResponse) => void;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> }) => void) | null;
}

const quickPrompts = [
  'What is my name?',
  'What medicines do I take?',
  'Did I take my morning medicine?',
  'What is my latest blood pressure?',
  'When is my next medicine?',
];

/**
 * Combines 21st MCP Speech Input web speech patterns, Hairline SVG orb animations,
 * deterministic Layer-1 SOS detection, and safe Gemini/fallback medication Q&A.
 */
export const ResidentVoiceAssistant: React.FC<ResidentVoiceAssistantProps> = ({
  residentFirstName,
  onEmergencyTriggered,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: `Hello ${residentFirstName}. Ask me anything — your medicines, vital readings, schedule, general health questions, or simply chat with me.`,
      mode: 'rule_fallback',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceNote, setVoiceNote] = useState('');
  const [activeEmergency, setActiveEmergency] = useState<ResidentSosResponse | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    setTtsSupported('speechSynthesis' in window);

    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (messages.length > 1) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages]);

  const speakResponse = (text: string) => {
    if (!ttsSupported || !autoSpeak) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.92; // Clear, comfortable pace for elderly listeners
      utterance.pitch = 1.0;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeaking(false);
    }
  };

  const stopSpeaking = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const submitQuestion = async (question: string, channel: 'text' | 'voice') => {
    const clean = question.trim();
    if (!clean || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'resident',
      text: clean,
      channel,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setLoading(true);
    setVoiceNote('');

    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-6)
        .map((m) => ({ sender: m.sender, text: m.text }));

      const { data } = await api.post<{
        isEmergency: boolean;
        mode: ChatMessage['mode'];
        usedGemini: boolean;
        fallbackUsed: boolean;
        reply: string;
        emergency?: ResidentSosResponse;
      }>('/resident-portal/assistant/ask', {
        question: clean,
        channel,
        history: historyPayload,
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: data.reply,
        mode: data.mode,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (data.isEmergency && data.emergency) {
        setActiveEmergency(data.emergency);
        onEmergencyTriggered?.(data.emergency);
        if (ttsSupported) {
          speakResponse(
            'Urgent safety alert sent to your nurse and doctor. Please stay seated and wait for the care team.'
          );
        }
      } else {
        speakResponse(data.reply);
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Sorry, I could not check your records right now. Please tap Call Nurse if you need help.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          text: `${msg} Please confirm with your doctor.`,
          mode: 'rule_fallback',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const startVoiceCapture = () => {
    setVoiceNote('');
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('Voice dictation is not supported in this browser. Type your question below instead.');
      return;
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setListening(false);
      return;
    }

    stopSpeaking();

    try {
      const recognition = new SpeechRec();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      let latestFinal = '';
      recognition.onstart = () => setListening(true);
      recognition.onresult = (event) => {
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item[0]?.transcript || '';
          if (item.isFinal) {
            latestFinal += (latestFinal ? ' ' : '') + text;
          } else {
            interim += text;
          }
        }
        setInputText((latestFinal || interim).trim());
      };
      recognition.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed') {
          setVoiceNote('Microphone access was blocked. Allow microphone permission or type below.');
        } else {
          setVoiceNote('Voice capture paused. You can edit or send your text below.');
        }
      };
      recognition.onend = () => {
        setListening(false);
        if (latestFinal.trim()) {
          void submitQuestion(latestFinal.trim(), 'voice');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNote('Could not start voice input. Please type your question below.');
    }
  };

  const orbState: VoiceOrbState = activeEmergency
    ? 'sos'
    : listening
    ? 'listening'
    : speaking
    ? 'speaking'
    : 'idle';

  return (
    <section
      id="resident-ai-assistant"
      className="rounded-card border-2 border-rule bg-surface p-5 sm:p-6 space-y-5"
      aria-label="AI Health Assistant and Voice Companion"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-rule pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-accent font-medium text-sm">
            <Bot className="h-5 w-5" />
            <span>AI Health Assistant &amp; Voice Companion</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
            Ask About Your Medicines or Vitals
          </h2>
          <p className="text-sm text-muted">
            Checks your own schedule &amp; MAR safely. Emergency symptoms immediately alert your nurse and doctor.
          </p>
        </div>

        <HairlineVoiceCompanionOrb state={orbState} />
      </div>

      {/* Prominent Immediate SOS Emergency Screen Banner */}
      {activeEmergency && (
        <div
          role="alert"
          className="rounded-card border-2 border-error bg-error-soft p-5 space-y-4 text-ink"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="rounded-input bg-error p-2.5 text-white shrink-0">
                <ShieldAlert className="h-7 w-7" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-error-ink">
                  EMERGENCY SOS ALERT ACTIVE (#{activeEmergency.sosId})
                </h3>
                <p className="text-sm font-medium mt-1">
                  Detected: <span className="underline">{activeEmergency.triggerPhrase}</span>. Stay seated or lie down safely. Help has been notified.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveEmergency(null)}
            >
              Hide banner
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-input border border-error/30 bg-surface p-3.5 space-y-1">
              <p className="font-semibold text-ink">Care Team Notified</p>
              <p className="text-ink-2">Nurse: {activeEmergency.careTeam.nurse?.name || 'On-duty Nurse'}</p>
              <p className="text-ink-2">Doctor: {activeEmergency.careTeam.doctor?.name || 'On-duty Doctor'}</p>
              <p className="text-xs font-mono text-muted mt-1">
                Alert mode: {activeEmergency.notificationMode === 'simulated' ? 'SIMULATED (Dev/Demo)' : 'LIVE'}
              </p>
            </div>
            <div className="rounded-input border border-error/30 bg-surface p-3.5 space-y-2">
              <p className="font-semibold text-ink">Delivery Status</p>
              <ul className="space-y-1 text-xs">
                {activeEmergency.deliveries.map((d, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2">
                    <span>{d.role} ({d.channel})</span>
                    <span className="font-mono font-semibold uppercase">
                      {d.status === 'simulated' ? 'Simulated' : d.status}
                    </span>
                  </li>
                ))}
              </ul>
              {activeEmergency.facilityEmergencyPhone && (
                <a
                  href={`tel:${activeEmergency.facilityEmergencyPhone.replace(/[^\d+]/g, '')}`}
                  className="mt-2 inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-input bg-error px-4 py-2 text-sm font-bold text-white"
                >
                  <Phone className="h-4 w-4" />
                  <span>Call Emergency Desk ({activeEmergency.facilityEmergencyPhone})</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Voice Controls Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={listening ? 'danger' : 'primary'}
          size="md"
          onClick={startVoiceCapture}
          disabled={loading}
          className="min-h-[54px] px-5 text-base font-semibold"
        >
          {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          <span>{listening ? 'Stop Listening' : speechSupported ? 'Speak Question' : 'Voice Unavailable (Type Below)'}</span>
        </Button>

        {ttsSupported && (
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => setAutoSpeak((v) => !v)}
            className="min-h-[54px] text-sm"
          >
            {autoSpeak ? <Volume2 className="h-5 w-5 text-accent" /> : <VolumeX className="h-5 w-5 text-muted" />}
            <span>{autoSpeak ? 'Read Replies Aloud: On' : 'Read Replies Aloud: Off'}</span>
          </Button>
        )}

        {speaking && (
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={stopSpeaking}
            className="min-h-[54px] text-sm font-semibold"
          >
            <VolumeX className="h-5 w-5" />
            <span>Stop Speaking</span>
          </Button>
        )}
      </div>

      {voiceNote && (
        <div className="rounded-input border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-sm text-warning-ink">
          {voiceNote}
        </div>
      )}

      {/* Quick Elderly-Friendly Question Chips */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(prompt, 'text')}
            className="min-h-[44px] rounded-pill border border-rule bg-paper-2 px-4 py-2 text-sm font-medium text-ink hover:border-accent hover:bg-paper-3 transition-colors duration-micro"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Accessible Conversation History */}
      <div className="max-h-80 overflow-y-auto rounded-input border border-rule bg-paper p-4 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-card px-4 py-3 text-base leading-relaxed whitespace-pre-line ${
              m.sender === 'resident'
                ? 'ml-auto max-w-[85%] bg-accent text-accent-ink'
                : m.mode === 'deterministic_sos'
                ? 'mr-auto max-w-[92%] border-2 border-error bg-error-soft text-error-ink font-semibold'
                : 'mr-auto max-w-[92%] border border-rule bg-surface text-ink'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs opacity-80 mb-1">
              <span className="font-semibold">
                {m.sender === 'resident' ? 'You' : 'MedAlert Assistant'}
              </span>
              {m.sender === 'assistant' && m.mode && (
                <span className="font-mono text-[11px]">
                  {m.mode === 'gemini'
                    ? 'Gemini Safe Mode'
                    : m.mode === 'deterministic_sos'
                    ? 'SOS Safety Engine'
                    : m.mode === 'safety_refusal'
                    ? 'Safety Guardrail'
                    : 'MedAlert Companion'}
                </span>
              )}
            </div>
            <p>{m.text}</p>
            {m.sender === 'assistant' && ttsSupported && (
              <button
                type="button"
                onClick={() => speakResponse(m.text)}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Listen again</span>
              </button>
            )}
          </div>
        ))}
        <div ref={transcriptEndRef} />
      </div>

      {/* Text Input Fallback / Manual Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(inputText, 'text');
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <label htmlFor="resident-assistant-input" className="sr-only">
          Ask MedAlert Health Assistant
        </label>
        <input
          id="resident-assistant-input"
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Type your question here (e.g., Did I take my sugar tablet?)"
          className="flex-1 min-h-[52px] rounded-input border border-rule bg-paper px-4 py-3 text-base text-ink focus:border-accent"
        />
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={loading}
          disabled={!inputText.trim()}
          className="min-h-[52px] px-6 text-base font-semibold"
        >
          <Send className="h-5 w-5" />
          <span>Ask</span>
        </Button>
      </form>

      <div className="flex items-start gap-2 text-xs text-muted">
        <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
        <span>
          This helper reads your facility medication &amp; MAR record. It never replaces a doctor or nurse and never advises changing or adding doses.
        </span>
      </div>
    </section>
  );
};
