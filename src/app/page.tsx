"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FileDown,
  FileText,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AgreementPreview } from "@/components/AgreementPreview";
import {
  EMPTY_RENTAL_FIELDS,
  FIELD_LABELS,
  type RentalAgreementFields,
  type RentalSubCategory,
} from "@/lib/agreement";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

type SpeechLangOption = "" | "hi" | "en" | "te";

const INITIAL_GREETING =
  "నమస్కారం! అగ్రిమెంట్ ఏఐకి స్వాగతం. ఈరోజు మీరు ఏ అగ్రిమెంట్ తయారు చేయాలనుకుంటున్నారు? ఇది ఇంటి అద్దె కోసమా లేక వ్యాపారం కోసమా?";

// Cache exact real-time silent PCM16 frame for a given chunk length to keep Scribe WS alive without extra audio duration
const silentFrameCache = new Map<number, string>();
function getSilentPcm16Base64(inputLength: number, inputRate: number): string {
  const targetSamples = Math.max(1, Math.floor((inputLength * 16000) / inputRate));
  const cached = silentFrameCache.get(targetSamples);
  if (cached) return cached;
  const byteLen = targetSamples * 2;
  const zeroStr = "\0".repeat(byteLen);
  const encoded = btoa(zeroStr);
  silentFrameCache.set(targetSamples, encoded);
  return encoded;
}

function float32ToPcm16Base64(input: Float32Array, inputRate: number): string {
  const targetRate = 16000;
  if (inputRate === targetRate) {
    const buffer = new ArrayBuffer(input.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < input.length; i++) {
      const sample = Math.max(-1, Math.min(1, input[i]));
      view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    }
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  // Box-filter averaging downsample to avoid aliasing distortion on 44.1kHz/48kHz mobile mics
  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const buffer = new ArrayBuffer(newLength * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const avg = count > 0 ? sum / count : input[Math.min(input.length - 1, start)];
    const sample = Math.max(-1, Math.min(1, avg));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export default function HomePage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [fields, setFields] = useState<RentalAgreementFields>(EMPTY_RENTAL_FIELDS);
  const [subCategory, setSubCategory] = useState<RentalSubCategory>("unknown");
  const [customClauseAsked, setCustomClauseAsked] = useState(false);
  const [readyToGenerate, setReadyToGenerate] = useState(false);
  const [newCustomClause, setNewCustomClause] = useState("");
  const [speechLanguage, setSpeechLanguage] = useState<SpeechLangOption>("");

  const [sessionActive, setSessionActive] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "connecting" | "listening" | "thinking" | "speaking"
  >("idle");
  const [muted, setMuted] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [partialTranscript, setPartialTranscript] = useState("");
  const [textInput, setTextInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rightTab, setRightTab] = useState<"preview" | "fields">("preview");
  const [stampMargin, setStampMargin] = useState(true);
  const [finalizing, setFinalizing] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playbackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const greetingArrayBufferRef = useRef<ArrayBuffer | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const isSpeakingRef = useRef(false);
  const echoCooldownUntilRef = useRef(0);
  const mutedRef = useRef(false);
  const sessionDesiredRef = useRef(false);
  const speechLanguageRef = useRef<SpeechLangOption>("");
  const messagesRef = useRef<ChatMessage[]>([]);
  const fieldsRef = useRef<RentalAgreementFields>(EMPTY_RENTAL_FIELDS);
  const subCategoryRef = useRef<RentalSubCategory>("unknown");
  const customClauseAskedRef = useRef(false);
  const processingTurnRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    speechLanguageRef.current = speechLanguage;
  }, [speechLanguage]);

  // Scroll ONLY the inner conversation container, never the full page
  useEffect(() => {
    messagesRef.current = messages;
    const container = chatScrollRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, partialTranscript]);

  useEffect(() => {
    fieldsRef.current = fields;
  }, [fields]);

  useEffect(() => {
    subCategoryRef.current = subCategory;
  }, [subCategory]);

  useEffect(() => {
    customClauseAskedRef.current = customClauseAsked;
  }, [customClauseAsked]);

  const filledCount = useMemo(() => {
    return FIELD_LABELS.filter((item) => {
      const val = fields[item.key];
      return typeof val === "string" && val.trim().length > 0;
    }).length;
  }, [fields]);

  const hasOpenSocket = useCallback(() => {
    return Boolean(wsRef.current && wsRef.current.readyState === WebSocket.OPEN);
  }, []);

  const stopAiSpeech = useCallback(() => {
    if (playbackSourceRef.current) {
      try {
        playbackSourceRef.current.stop();
        playbackSourceRef.current.disconnect();
      } catch {
        // Ignore if already stopped
      }
      playbackSourceRef.current = null;
    }
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.src = "";
      currentAudioRef.current = null;
    }
    isSpeakingRef.current = false;
  }, []);

  const speakText = useCallback(
    async (text: string, isGreeting = false) => {
      if (!ttsEnabled) {
        setStatus(hasOpenSocket() ? "listening" : "idle");
        return;
      }

      stopAiSpeech();
      isSpeakingRef.current = true;
      setStatus("speaking");

      try {
        let arrayBuf: ArrayBuffer | null = isGreeting
          ? greetingArrayBufferRef.current
          : null;

        if (!arrayBuf) {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.error || `TTS HTTP ${res.status}`);
          }
          arrayBuf = await res.arrayBuffer();
          if (isGreeting) {
            greetingArrayBufferRef.current = arrayBuf;
          }
        }

        const ctx = audioCtxRef.current;
        if (ctx && ctx.state !== "closed") {
          if (ctx.state === "suspended") {
            await ctx.resume();
          }
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          await new Promise<void>((resolve) => {
            const source = ctx.createBufferSource();
            source.buffer = decoded;
            source.connect(ctx.destination);
            playbackSourceRef.current = source;
            source.onended = () => {
              playbackSourceRef.current = null;
              resolve();
            };
            source.start(0);
          });
        } else {
          const blob = new Blob([arrayBuf], { type: "audio/mpeg" });
          const audioUrl = URL.createObjectURL(blob);
          const audio = new Audio(audioUrl);
          currentAudioRef.current = audio;
          await new Promise<void>((resolve) => {
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            audio.play().catch(() => resolve());
          });
          URL.revokeObjectURL(audioUrl);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "TTS playback failed";
        setErrorMsg(`Voice playback error: ${msg}`);
      } finally {
        // Keep mic silenced briefly after TTS playback ends so speaker echo / audio buffers flush cleanly
        echoCooldownUntilRef.current = Date.now() + 500;
        isSpeakingRef.current = false;
        currentAudioRef.current = null;
        playbackSourceRef.current = null;
        setStatus(hasOpenSocket() ? "listening" : "idle");
      }
    },
    [hasOpenSocket, stopAiSpeech, ttsEnabled]
  );

  const handleUserTurn = useCallback(
    async (userText: string) => {
      const trimmed = userText.trim();
      if (!trimmed || processingTurnRef.current) return;

      processingTurnRef.current = true;
      setPartialTranscript("");
      setErrorMsg(null);

      const nextMessages: ChatMessage[] = [
        ...messagesRef.current,
        { role: "user", content: trimmed },
      ];
      setMessages(nextMessages);
      setStatus("thinking");

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: nextMessages,
            currentFields: fieldsRef.current,
            subCategory: subCategoryRef.current,
            customClauseAsked: customClauseAskedRef.current,
            preferredLanguage: speechLanguageRef.current,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Chat API failed");
        }

        if (data.subCategory) {
          setSubCategory(data.subCategory);
        }
        if (typeof data.customClauseAsked === "boolean") {
          setCustomClauseAsked(data.customClauseAsked);
        }
        if (data.updatedFields) {
          setFields((prev) => ({
            ...prev,
            ...data.updatedFields,
            specialClauses: Array.isArray(data.updatedFields.specialClauses)
              ? data.updatedFields.specialClauses
              : prev.specialClauses,
          }));
        }
        if (typeof data.readyToGenerate === "boolean") {
          setReadyToGenerate(data.readyToGenerate);
        }

        const assistantReply = data.reply as string;
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: assistantReply },
        ]);
        await speakText(assistantReply, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Conversation error";
        setErrorMsg(msg);
        setStatus(hasOpenSocket() ? "listening" : "idle");
      } finally {
        processingTurnRef.current = false;
      }
    },
    [hasOpenSocket, speakText]
  );

  const openScribeWebSocket = useCallback(
    async (audioCtx: AudioContext, langOverride?: SpeechLangOption) => {
      const tokenRes = await fetch("/api/stt-token", { method: "POST" });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.token) {
        throw new Error(tokenData.error || "Failed to obtain STT token");
      }

      if (!sessionDesiredRef.current) return null;

      const selectedLang =
        langOverride !== undefined ? langOverride : speechLanguageRef.current;

      const params = new URLSearchParams({
        model_id: "scribe_v3_live",
        commit_strategy: "vad",
        audio_format: "pcm_16000",
        vad_threshold: "0.55",
        vad_silence_threshold_secs: "0.9",
        min_speech_duration_ms: "250",
        min_silence_duration_ms: "600",
        no_verbatim: "true",
        filter_background_audio: "true",
        token: tokenData.token,
      });

      // Only pass language_code when the user explicitly selects a language
      if (selectedLang) {
        params.append("language_code", selectedLang);
      }

      const ws = new WebSocket(
        `wss://api.elevenlabs.io/v1/speech-to-text/realtime?${params.toString()}`
      );
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const transcriptText = (data.text ?? data.transcript ?? "").trim();
          const ignoreForPlayback =
            isSpeakingRef.current ||
            processingTurnRef.current ||
            Date.now() < echoCooldownUntilRef.current;

          if (data.message_type === "partial_transcript") {
            if (!ignoreForPlayback) {
              setPartialTranscript(transcriptText);
            }
          } else if (data.message_type === "committed_transcript") {
            setPartialTranscript("");
            if (!ignoreForPlayback && transcriptText) {
              void handleUserTurn(transcriptText);
            }
          } else if (data.message_type && data.message_type.includes("error")) {
            setErrorMsg(data.message || data.error || "Realtime STT error");
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        if (sessionDesiredRef.current) {
          setErrorMsg("Live STT connection interrupted—reconnecting...");
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setPartialTranscript("");

        if (!sessionDesiredRef.current) {
          setSessionActive(false);
          setStatus("idle");
          return;
        }

        // Auto-reconnect seamlessly if the user didn't click End Call
        setTimeout(() => {
          if (
            sessionDesiredRef.current &&
            !wsRef.current &&
            audioCtxRef.current &&
            audioCtxRef.current.state !== "closed"
          ) {
            openScribeWebSocket(audioCtxRef.current)
              .then(() => {
                setErrorMsg(null);
                if (!isSpeakingRef.current && !processingTurnRef.current) {
                  setStatus("listening");
                }
              })
              .catch(() => {
                setErrorMsg("Live STT disconnected. Tap Start Live Voice to resume.");
                setSessionActive(false);
                setStatus("idle");
                sessionDesiredRef.current = false;
              });
          }
        }, 500);
      };

      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        setTimeout(() => {
          if (ws.readyState !== WebSocket.OPEN) {
            reject(new Error("WebSocket connection timed out"));
          }
        }, 10000);
      });

      return ws;
    },
    [handleUserTurn]
  );

  const stopVoiceSession = useCallback(() => {
    sessionDesiredRef.current = false;
    stopAiSpeech();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.close();
    }
    setSessionActive(false);
    setPartialTranscript("");
    setStatus("idle");
  }, [stopAiSpeech]);

  const startVoiceSession = useCallback(async () => {
    setErrorMsg(null);
    setStatus("connecting");
    sessionDesiredRef.current = true;

    try {
      // Create & unlock AudioContext synchronously inside user click gesture
      const audioCtx = new AudioContext();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }
      audioCtxRef.current = audioCtx;

      // Capture microphone
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      // Open direct WebSocket to ElevenLabs Scribe v3 Live
      const ws = await openScribeWebSocket(audioCtx);
      if (!ws || !sessionDesiredRef.current) {
        stopVoiceSession();
        return;
      }

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      processor.onaudioprocess = (e) => {
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN) {
          return;
        }

        // Send silent keepalive frames while AI speaks/thinks, during post-TTS echo cooldown, or when muted
        const shouldSilence =
          mutedRef.current ||
          isSpeakingRef.current ||
          processingTurnRef.current ||
          Date.now() < echoCooldownUntilRef.current;

        const inputData = e.inputBuffer.getChannelData(0);
        const audioBase64 = shouldSilence
          ? getSilentPcm16Base64(inputData.length, audioCtx.sampleRate)
          : float32ToPcm16Base64(inputData, audioCtx.sampleRate);

        activeWs.send(
          JSON.stringify({
            message_type: "input_audio_chunk",
            audio_base_64: audioBase64,
            commit: false,
            sample_rate: 16000,
          })
        );
      };

      setSessionActive(true);

      if (messagesRef.current.length === 0) {
        setMessages([{ role: "assistant", content: INITIAL_GREETING }]);
        await speakText(INITIAL_GREETING, true);
      } else {
        setStatus("listening");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start voice session";
      setErrorMsg(msg);
      stopVoiceSession();
    }
  }, [openScribeWebSocket, speakText, stopVoiceSession]);

  const handleLanguageChange = async (newLang: SpeechLangOption) => {
    setSpeechLanguage(newLang);
    speechLanguageRef.current = newLang;

    // If a live session is active, swap the WebSocket seamlessly to apply the new language setting
    if (sessionDesiredRef.current && audioCtxRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      if (oldWs) {
        oldWs.onclose = null;
        oldWs.close();
      }
      try {
        await openScribeWebSocket(audioCtxRef.current, newLang);
        if (!isSpeakingRef.current && !processingTurnRef.current) {
          setStatus("listening");
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to switch language");
      }
    }
  };

  useEffect(() => {
    return () => {
      stopVoiceSession();
    };
  }, [stopVoiceSession]);

  const handleFinalizeDoc = async () => {
    setFinalizing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/generate-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields,
          subCategory,
          transcript: messages,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to finalize");
      if (data.subCategory) setSubCategory(data.subCategory);
      if (data.fields) setFields(data.fields);
      setRightTab("preview");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Finalize error");
    } finally {
      setFinalizing(false);
    }
  };

  const handleDownloadHtmlDoc = () => {
    const el = document.getElementById("agreement-printable");
    if (!el) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Rental Agreement</title><style>body{font-family:Georgia,serif;line-height:1.6;padding:32px;max-width:780px;margin:auto;color:#111}h1,h2{text-align:center;text-decoration:underline}p,li{text-align:justify}</style></head><body>${el.innerHTML}</body></html>`;
    const blob = new Blob([html], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Rental_Agreement_${fields.firstPartyName || "Draft"}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    const msg = textInput;
    setTextInput("");
    if (messages.length === 0) {
      messagesRef.current = [{ role: "assistant", content: INITIAL_GREETING }];
      setMessages([{ role: "assistant", content: INITIAL_GREETING }]);
    }
    void handleUserTurn(msg);
  };

  const handleAddCustomClause = (e: React.FormEvent) => {
    e.preventDefault();
    const clause = newCustomClause.trim();
    if (!clause) return;
    setFields((prev) => ({
      ...prev,
      specialClauses: [...(prev.specialClauses || []), clause],
    }));
    setNewCustomClause("");
  };

  const handleRemoveCustomClause = (idx: number) => {
    setFields((prev) => ({
      ...prev,
      specialClauses: (prev.specialClauses || []).filter((_, i) => i !== idx),
    }));
  };

  const languageStatusLabel =
    speechLanguage === "te"
      ? "Telugu"
      : speechLanguage === "hi"
      ? "Hindi"
      : speechLanguage === "en"
      ? "English"
      : "Auto-Detect";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="no-print border-b border-slate-800 bg-slate-900/70 px-4 py-3.5 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white">
              A
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight">
                Agreement AI Prototype
              </h1>
              <p className="text-xs text-slate-400">
                Scribe v3 Live (STT) • GPT-5.6 Luna (Intake &amp; Doc) • ElevenLabs v4
                Turbo (TTS)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
              <span>Language:</span>
              <select
                value={speechLanguage}
                onChange={(e) =>
                  void handleLanguageChange(e.target.value as SpeechLangOption)
                }
                aria-label="Speech Language"
                className="bg-transparent font-semibold text-indigo-300 focus:outline-none"
              >
                <option value="" className="bg-slate-900 text-slate-200">
                  Auto (Detect)
                </option>
                <option value="en" className="bg-slate-900 text-slate-200">
                  English
                </option>
                <option value="te" className="bg-slate-900 text-slate-200">
                  Telugu
                </option>
                <option value="hi" className="bg-slate-900 text-slate-200">
                  Hindi
                </option>
              </select>
            </label>

            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
              Type:{" "}
              <strong className="text-indigo-400">
                {subCategory === "residential"
                  ? "Residential Rental"
                  : subCategory === "commercial"
                  ? "Commercial Rental"
                  : "Detecting..."}
              </strong>
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
              Fields:{" "}
              <strong className="text-emerald-400">
                {filledCount}/{FIELD_LABELS.length}
              </strong>
            </span>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 p-4 lg:grid-cols-12 lg:p-6">
        {/* Left: Live Voice & Chat Panel */}
        <section className="no-print flex h-[72vh] flex-col rounded-xl border border-slate-800 bg-slate-900/60 sm:h-[82vh] lg:col-span-5">
          {/* Voice Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2">
              {!sessionActive ? (
                <button
                  onClick={startVoiceSession}
                  disabled={status === "connecting"}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Mic className="h-4 w-4" />
                  {status === "connecting" ? "Connecting..." : "Start Live Voice"}
                </button>
              ) : (
                <button
                  onClick={stopVoiceSession}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-rose-500"
                >
                  <PhoneOff className="h-4 w-4" />
                  End Call
                </button>
              )}

              {sessionActive && (
                <button
                  onClick={() => setMuted((m) => !m)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    muted
                      ? "border-amber-500/50 bg-amber-500/10 text-amber-300"
                      : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  }`}
                >
                  {muted ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" />
                  )}
                  {muted ? "Muted" : "Mic On"}
                </button>
              )}

              {status === "speaking" && (
                <button
                  onClick={() => {
                    stopAiSpeech();
                    setStatus(hasOpenSocket() ? "listening" : "idle");
                  }}
                  className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
                >
                  Skip Speech
                </button>
              )}
            </div>

            <button
              onClick={() => setTtsEnabled((v) => !v)}
              title="Toggle Voice Output"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-700"
            >
              {ttsEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
              )}
              {ttsEnabled ? "Voice On" : "Voice Off"}
            </button>
          </div>

          {/* Live Status Banner */}
          <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-950/40 px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "listening"
                    ? "animate-pulse bg-emerald-400"
                    : status === "speaking"
                    ? "animate-pulse bg-indigo-400"
                    : status === "thinking"
                    ? "animate-pulse bg-amber-400"
                    : "bg-slate-600"
                }`}
              />
              <span className="text-slate-300">
                {status === "idle"
                  ? "Ready — click Start Live Voice or type below"
                  : status === "listening"
                  ? `Listening (Scribe v3 Live • ${languageStatusLabel})...`
                  : status === "thinking"
                  ? "GPT-5.6 Luna extracting & thinking..."
                  : status === "speaking"
                  ? "Speaking (v4 Turbo)..."
                  : "Connecting to ElevenLabs..."}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="border-b border-rose-500/30 bg-rose-950/50 px-4 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Transcript Messages (only this container scrolls) */}
          <div
            ref={chatScrollRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
          >
            {messages.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/40 p-4 text-xs text-slate-400">
                Click <strong>Start Live Voice</strong> to begin. The AI greets you in
                Telugu, and you can reply in <strong>English, Telugu, or Hindi</strong>{" "}
                (or pick a specific language from the dropdown above).
              </div>
            )}

            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-800 bg-slate-800/80 text-slate-100"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}

            {partialTranscript && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-xl border border-indigo-500/40 bg-indigo-950/60 px-3.5 py-2 text-xs italic text-indigo-200">
                  {partialTranscript}...
                </div>
              </div>
            )}
          </div>

          {/* Text Input Fallback */}
          <form
            onSubmit={handleSendText}
            className="flex items-center gap-2 border-t border-slate-800 p-3"
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Or type / correct spellings here..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || status === "thinking"}
              className="rounded-lg bg-slate-800 p-2.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* Right: Document Preview & Extracted Fields */}
        <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/40 lg:col-span-7">
          {/* Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setRightTab("preview")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  rightTab === "preview"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Agreement Preview
              </button>
              <button
                onClick={() => setRightTab("fields")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  rightTab === "fields"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Collected Fields ({filledCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={stampMargin}
                  onChange={(e) => setStampMargin(e.target.checked)}
                  className="rounded border-slate-600"
                />
                Stamp Margin
              </label>

              <button
                onClick={handleFinalizeDoc}
                disabled={finalizing || messages.length === 0}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                  readyToGenerate
                    ? "bg-emerald-600 text-white hover:bg-emerald-500"
                    : "border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {finalizing ? "Polishing..." : "Finalize with LLM"}
              </button>

              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / PDF
              </button>

              <button
                onClick={handleDownloadHtmlDoc}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <FileDown className="h-3.5 w-3.5" />
                .DOC
              </button>
            </div>
          </div>

          <div className="max-h-[75vh] overflow-y-auto p-4 lg:max-h-[76vh]">
            {rightTab === "preview" ? (
              <AgreementPreview
                fields={fields}
                subCategory={subCategory}
                stampMargin={stampMargin}
              />
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {FIELD_LABELS.map((item) => (
                    <div key={item.key} className="space-y-1">
                      <label className="block text-xs font-medium text-slate-400">
                        {item.group} • {item.label}
                      </label>
                      <input
                        type="text"
                        value={(fields[item.key] as string) || ""}
                        onChange={(e) =>
                          setFields((prev) => ({
                            ...prev,
                            [item.key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                {/* Custom Points / Special Clauses Editor */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Custom Points / Special Clauses (Optional, added after point 12)
                  </h3>
                  {fields.specialClauses.length === 0 ? (
                    <p className="mb-3 text-xs text-slate-500">
                      No custom points added.
                    </p>
                  ) : (
                    <ul className="mb-3 space-y-2">
                      {fields.specialClauses.map((clause, idx) => (
                        <li
                          key={idx}
                          className="flex items-start justify-between gap-2 rounded border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
                        >
                          <span>
                            <strong>{13 + idx})</strong> {clause}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomClause(idx)}
                            className="text-slate-400 hover:text-rose-400"
                            title="Remove point"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form onSubmit={handleAddCustomClause} className="flex gap-2">
                    <input
                      type="text"
                      value={newCustomClause}
                      onChange={(e) => setNewCustomClause(e.target.value)}
                      placeholder="Add a custom point (e.g., One two-wheeler parking included)"
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Point
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
