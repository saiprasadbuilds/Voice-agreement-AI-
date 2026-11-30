"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FileDown,
  FileText,
  Mic,
  MicOff,
  PhoneOff,
  Printer,
  Send,
  Sparkles,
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

const INITIAL_GREETING =
  "Hi! Welcome to Agreement AI. Which agreement would you like to create today, and is it for residential or commercial use?";

function float32ToPcm16Base64(input: Float32Array, inputRate: number): string {
  const targetRate = 16000;
  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const buffer = new ArrayBuffer(newLength * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < newLength; i++) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio));
    const sample = Math.max(-1, Math.min(1, input[srcIdx]));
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
  const [readyToGenerate, setReadyToGenerate] = useState(false);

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
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const greetingCacheRef = useRef<string | null>(null);

  const isSpeakingRef = useRef(false);
  const mutedRef = useRef(false);
  const messagesRef = useRef<ChatMessage[]>([]);
  const fieldsRef = useRef<RentalAgreementFields>(EMPTY_RENTAL_FIELDS);
  const subCategoryRef = useRef<RentalSubCategory>("unknown");
  const processingTurnRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    messagesRef.current = messages;
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    fieldsRef.current = fields;
  }, [fields]);

  useEffect(() => {
    subCategoryRef.current = subCategory;
  }, [subCategory]);

  const filledCount = useMemo(() => {
    return FIELD_LABELS.filter((item) => {
      const val = fields[item.key];
      return typeof val === "string" && val.trim().length > 0;
    }).length;
  }, [fields]);

  const stopAiSpeech = useCallback(() => {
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
        setStatus(wsRef.current ? "listening" : "idle");
        return;
      }

      stopAiSpeech();
      isSpeakingRef.current = true;
      setStatus("speaking");

      try {
        let audioUrl = isGreeting ? greetingCacheRef.current : null;

        if (!audioUrl) {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          });
          if (!res.ok) {
            throw new Error("TTS request failed");
          }
          const blob = await res.blob();
          audioUrl = URL.createObjectURL(blob);
          if (isGreeting) {
            greetingCacheRef.current = audioUrl;
          }
        }

        const audio = new Audio(audioUrl);
        currentAudioRef.current = audio;

        await new Promise<void>((resolve) => {
          audio.onended = () => resolve();
          audio.onerror = () => resolve();
          audio.play().catch(() => resolve());
        });

        if (!isGreeting && audioUrl !== greetingCacheRef.current) {
          URL.revokeObjectURL(audioUrl);
        }
      } catch (err) {
        console.error("TTS playback error:", err);
      } finally {
        isSpeakingRef.current = false;
        currentAudioRef.current = null;
        setStatus(wsRef.current ? "listening" : "idle");
      }
    },
    [stopAiSpeech, ttsEnabled]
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
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Chat API failed");
        }

        if (data.subCategory) {
          setSubCategory(data.subCategory);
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
        setStatus(wsRef.current ? "listening" : "idle");
      } finally {
        processingTurnRef.current = false;
      }
    },
    [speakText]
  );

  const stopVoiceSession = useCallback(() => {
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
      wsRef.current.close();
      wsRef.current = null;
    }
    setSessionActive(false);
    setPartialTranscript("");
    setStatus("idle");
  }, [stopAiSpeech]);

  const startVoiceSession = useCallback(async () => {
    setErrorMsg(null);
    setStatus("connecting");

    try {
      // 1. Get ElevenLabs single-use realtime_scribe token
      const tokenRes = await fetch("/api/stt-token", { method: "POST" });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.token) {
        throw new Error(tokenData.error || "Failed to obtain STT token");
      }

      // 2. Capture microphone
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      // 3. Open direct WebSocket to ElevenLabs Scribe v3 Live
      const params = new URLSearchParams({
        model_id: "scribe_v3_live",
        commit_strategy: "vad",
        audio_format: "pcm_16000",
        vad_silence_threshold_secs: "0.9",
        min_silence_duration_ms: "600",
        no_verbatim: "true",
        filter_background_audio: "true",
        token: tokenData.token,
      });

      const ws = new WebSocket(
        `wss://api.elevenlabs.io/v1/speech-to-text/realtime?${params.toString()}`
      );
      wsRef.current = ws;

      ws.onopen = async () => {
        setSessionActive(true);
        source.connect(processor);
        processor.connect(audioCtx.destination);

        if (messagesRef.current.length === 0) {
          setMessages([{ role: "assistant", content: INITIAL_GREETING }]);
          await speakText(INITIAL_GREETING, true);
        } else {
          setStatus("listening");
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const transcriptText = (data.text ?? data.transcript ?? "").trim();

          if (data.message_type === "partial_transcript") {
            if (!isSpeakingRef.current && transcriptText) {
              setPartialTranscript(transcriptText);
            }
          } else if (data.message_type === "committed_transcript") {
            if (!isSpeakingRef.current && transcriptText) {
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
        setErrorMsg("Live STT WebSocket connection error.");
      };

      ws.onclose = () => {
        setSessionActive(false);
        setStatus("idle");
      };

      processor.onaudioprocess = (e) => {
        if (
          ws.readyState !== WebSocket.OPEN ||
          mutedRef.current ||
          isSpeakingRef.current ||
          processingTurnRef.current
        ) {
          return;
        }
        const inputData = e.inputBuffer.getChannelData(0);
        const audioBase64 = float32ToPcm16Base64(inputData, audioCtx.sampleRate);
        ws.send(
          JSON.stringify({
            message_type: "input_audio_chunk",
            audio_base_64: audioBase64,
            commit: false,
            sample_rate: 16000,
          })
        );
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start voice session";
      setErrorMsg(msg);
      stopVoiceSession();
    }
  }, [handleUserTurn, speakText, stopVoiceSession]);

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="no-print border-b border-slate-800 bg-slate-900/70 px-6 py-3.5 backdrop-blur">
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

          <div className="flex items-center gap-2.5">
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
        <section className="no-print flex h-[82vh] flex-col rounded-xl border border-slate-800 bg-slate-900/60 lg:col-span-5">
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
                  {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {muted ? "Muted" : "Mic On"}
                </button>
              )}

              {status === "speaking" && (
                <button
                  onClick={() => {
                    stopAiSpeech();
                    setStatus(wsRef.current ? "listening" : "idle");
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
              <span className="capitalize text-slate-300">
                {status === "idle"
                  ? "Ready — click Start Live Voice or type below"
                  : status === "listening"
                  ? "Listening (Scribe v3 Live VAD turn detection)..."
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

          {/* Transcript Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/40 p-4 text-xs text-slate-400">
                Click <strong>Start Live Voice</strong> to begin. The AI will greet you,
                figure out whether you need a <strong>Residential</strong> or{" "}
                <strong>Commercial</strong> rental agreement from your situation, and
                fill the agreement on the right in real time.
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
            <div ref={chatEndRef} />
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
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
