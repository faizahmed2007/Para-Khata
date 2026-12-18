import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { useKhata } from '../context/KhataContext';
import { DEFAULT_SAMPLE_WHATSAPP, formatINR, getTodayIso, langDisplayName } from '../data/seedData';
import { apiFetch } from '../lib/api';
import { AppRoute, DraftOrderItem, ParseOrderApiResponse } from '../types/khata';
import { AddCustomerModal } from './AddCustomerModal';
import { AppShell } from './AppShell';

type ScreenState = 'filled' | 'empty' | 'loading' | 'error';

interface NewMessageViewProps {
  preselectedCustomerId?: string;
  onNavigate: (route: AppRoute) => void;
}

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

function inferAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const ext = file.name.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'wav':
      return 'audio/wav';
    case 'm4a':
    case 'mp4':
      return 'audio/mp4';
    case 'ogg':
    case 'opus':
      return 'audio/ogg';
    case 'webm':
      return 'audio/webm';
    case 'aac':
      return 'audio/aac';
    case 'flac':
      return 'audio/flac';
    default:
      return 'audio/mp3';
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function NewMessageView({ preselectedCustomerId, onNavigate }: NewMessageViewProps) {
  const { activeShop, customers, setDraftOrder } = useKhata();

  const defaultCustId =
    preselectedCustomerId ||
    customers.find((c) => c.id === 'rina_das')?.id ||
    customers[0]?.id ||
    '';

  const [selectedCustomerId, setSelectedCustomerId] = useState(defaultCustId);
  const [messageText, setMessageText] = useState(DEFAULT_SAMPLE_WHATSAPP);
  const [screenState, setScreenState] = useState<ScreenState>('filled');
  const [voiceTranscriptReady, setVoiceTranscriptReady] = useState(false);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState('');
  const [loadingLabel, setLoadingLabel] = useState('Recalling memory & reading order...');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (preselectedCustomerId) {
      setSelectedCustomerId(preselectedCustomerId);
    } else if (!selectedCustomerId && customers.length > 0) {
      setSelectedCustomerId(
        customers.find((c) => c.id === 'rina_das')?.id || customers[0].id,
      );
    }
  }, [preselectedCustomerId, selectedCustomerId, customers]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) {
        URL.revokeObjectURL(audioPreviewUrl);
      }
    };
  }, [audioPreviewUrl]);

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  const clearAudioPreview = () => {
    setVoiceTranscriptReady(false);
    setAudioPreviewUrl(null);
  };

  const transcribeAudioBlob = async (blob: Blob, mimeType: string) => {
    if (blob.size > MAX_AUDIO_BYTES) {
      setErrorDetail('Audio file is larger than 10 MB. Please upload a shorter voice note.');
      setScreenState('error');
      return;
    }

    setScreenState('loading');
    setLoadingLabel('Transcribing voice order in Bengali, Hindi, or English...');
    setVoiceTranscriptReady(false);
    const nextPreviewUrl = URL.createObjectURL(blob);
    setAudioPreviewUrl(nextPreviewUrl);

    try {
      const arrayBuf = await blob.arrayBuffer();
      const audioBase64 = uint8ToBase64(new Uint8Array(arrayBuf));

      const data = await apiFetch<{ text: string }>('/api/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          audioBase64,
          mimeType,
          languageHint: selectedCustomer?.preferredLanguage,
        }),
      });

      setMessageText(data.text);
      setVoiceTranscriptReady(true);
      setScreenState('filled');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio transcription failed.';
      setErrorDetail(msg);
      setScreenState('error');
    }
  };

  const stopRecordingTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecordingSeconds(0);
  };

  const handleToggleSpeak = async () => {
    if (isRecording && recorderRef.current) {
      stopRecordingTimer();
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorDetail(
        'Microphone recording is not supported in this browser. Try pasting text or uploading an audio file.',
      );
      setScreenState('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopRecordingTimer();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const finalMime = recorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: finalMime });
        if (audioBlob.size > 0) {
          transcribeAudioBlob(audioBlob, finalMime);
        }
      };

      recorderRef.current = recorder;
      setRecordingSeconds(0);
      recorder.start();
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      stopRecordingTimer();
      const msg =
        err instanceof Error ? err.message : 'Microphone access was denied or unavailable.';
      setErrorDetail(msg);
      setScreenState('error');
    }
  };

  const handleAudioFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await transcribeAudioBlob(file, inferAudioMimeType(file));
  };

  const handleDraftOrder = async () => {
    const trimmed = messageText.trim();
    if (!trimmed || !selectedCustomer) {
      setScreenState('empty');
      return;
    }

    setScreenState('loading');
    setLoadingLabel('Recalling customer memory & drafting order...');
    try {
      const todayIso = getTodayIso();
      const data = await apiFetch<ParseOrderApiResponse>('/api/parse-order', {
        method: 'POST',
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.name,
          message: trimmed,
          previousDue: selectedCustomer.balanceDue,
          todayIso,
        }),
      });

      const parsedItems: DraftOrderItem[] = (data.items || []).map((item, idx) => ({
        id: `item-${Date.now()}-${idx}`,
        name: item.name,
        qty: item.qty,
        unit: item.unit,
        rate: item.rate,
        source: item.source === 'memory' ? 'memory' : 'message',
        rateMatched: item.rateMatched,
      }));

      setDraftOrder({
        customerId: selectedCustomer.id,
        originalMessage: trimmed,
        recalledMemory: data.recalledMemory || 'Nothing is known about this customer yet.',
        items: parsedItems,
        deliveryDate: data.deliveryDate || todayIso,
        slotLabel: data.slotLabel || '',
        paymentOrPromiseMentioned: data.paymentOrPromiseMentioned || '',
        unclear: Array.isArray(data.unclear) ? data.unclear : [],
      });
      onNavigate({ name: 'draft-order' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse order message.';
      setErrorDetail(msg);
      setScreenState('error');
    }
  };

  const handleOpenManualDraft = () => {
    if (!selectedCustomer) return;
    setDraftOrder({
      customerId: selectedCustomer.id,
      originalMessage: messageText.trim() || 'Manual entry',
      recalledMemory: 'Manual entry (memory check skipped)',
      items: [
        {
          id: `item-${Date.now()}`,
          name: '',
          qty: 1,
          unit: 'kg',
          rate: 0,
          source: 'message',
        },
      ],
      deliveryDate: getTodayIso(),
      slotLabel: '',
      paymentOrPromiseMentioned: '',
      unclear: [],
    });
    onNavigate({ name: 'draft-order' });
  };

  const ctaDisabled =
    screenState === 'loading' || isRecording || !messageText.trim() || !selectedCustomer;

  return (
    <AppShell
      route={{ name: 'new-message', preselectedCustomerId }}
      onNavigate={onNavigate}
      title="New Message"
      subtitle="Paste or speak order"
    >
      <div className="max-w-2xl w-full mx-auto flex flex-col gap-4">
        {/* Live Recording Banner */}
        {isRecording && (
          <div
            role="status"
            aria-live="polite"
            className="px-4 py-3 rounded bg-light-error-container border border-light-error text-light-on-error-container flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="material-symbols-outlined text-lg text-light-error animate-pulse shrink-0"
                aria-hidden="true"
              >
                mic
              </span>
              <div className="min-w-0">
                <p className="font-title text-sm font-semibold">
                  Listening... ({formatDuration(recordingSeconds)})
                </p>
                <p className="font-body text-xs">
                  Speak in Bengali, Hindi, or English, then tap Stop recording.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleSpeak}
              className="min-h-10 px-3 rounded bg-light-error text-light-on-error font-label text-xs font-semibold shrink-0"
            >
              Stop &amp; transcribe
            </button>
          </div>
        )}

        {/* Voice transcript review banner */}
        {voiceTranscriptReady && (
          <div className="px-4 py-3 rounded bg-light-tertiary-container border border-light-tertiary text-light-on-tertiary-container flex flex-col gap-2.5 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="material-symbols-outlined text-lg text-light-tertiary shrink-0 mt-0.5" aria-hidden="true">
                  graphic_eq
                </span>
                <div>
                  <p className="font-title font-semibold">Voice transcript ready</p>
                  <p className="font-body text-xs">
                    Review or fix any items/quantities below before tapping Draft order.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearAudioPreview}
                className="font-label text-xs font-semibold text-light-tertiary hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
            {audioPreviewUrl && (
              <audio
                controls
                src={audioPreviewUrl}
                className="w-full h-9"
                aria-label="Recorded or uploaded voice note playback"
              />
            )}
          </div>
        )}

        {/* Error Banner */}
        {screenState === 'error' && (
          <div
            role="region"
            aria-label="Error reading message"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded bg-light-error-container border border-light-error text-light-on-error-container"
          >
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <span
                className="material-symbols-outlined text-lg text-light-error shrink-0 mt-0.5"
                aria-hidden="true"
              >
                error
              </span>
              <div className="min-w-0">
                <h2 className="font-title text-base font-semibold text-light-on-error-container">
                  Could not read message
                </h2>
                <p className="font-body text-sm text-light-on-error-container break-words">
                  {errorDetail}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenManualDraft}
                className="min-h-10 px-3 py-1 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-[13px] font-semibold"
              >
                Enter manually
              </button>
              <button
                type="button"
                onClick={() => setScreenState(messageText.trim() ? 'filled' : 'empty')}
                className="min-h-10 px-3 py-1 rounded bg-light-surface-container-lowest text-light-error border border-light-error font-label text-[13px] font-semibold"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Customer Picker */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-[13px] font-semibold text-light-on-surface">
              Customer
            </span>
            {selectedCustomer ? (
              <span className="font-label text-[11px] font-semibold px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant">
                Reminders: {langDisplayName(selectedCustomer.preferredLanguage)}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setAddCustomerOpen(true)}
                className="font-label text-xs font-semibold text-light-primary hover:underline"
              >
                + Add customer
              </button>
            )}
          </div>
          <select
            value={selectedCustomerId}
            onChange={(e) => {
              if (e.target.value === '__add_new__') {
                setAddCustomerOpen(true);
              } else {
                setSelectedCustomerId(e.target.value);
              }
            }}
            className="min-h-12 w-full px-3 py-2 rounded bg-light-surface-container-lowest border border-light-outline text-light-on-surface font-body text-base focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
          >
            {customers.length === 0 && (
              <option value="" disabled>
                No customers yet — add your first customer
              </option>
            )}
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({formatINR(c.balanceDue)} due)
              </option>
            ))}
            <option value="__add_new__">+ Add new customer</option>
          </select>
        </label>

        {/* Large WhatsApp Message Box */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="whatsapp-box"
              className="font-label text-[13px] font-semibold text-light-on-surface"
            >
              WhatsApp message
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMessageText(DEFAULT_SAMPLE_WHATSAPP);
                  clearAudioPreview();
                  setScreenState('filled');
                }}
                className="font-label text-xs font-semibold text-light-primary hover:underline"
              >
                Sample order
              </button>
              <button
                type="button"
                onClick={() => {
                  setMessageText('same as last time, plus 2 kg atta');
                  clearAudioPreview();
                  setScreenState('filled');
                }}
                className="font-label text-xs font-semibold text-light-tertiary hover:underline"
              >
                &ldquo;Same as last time&rdquo;
              </button>
            </div>
          </div>
          <textarea
            id="whatsapp-box"
            rows={5}
            value={messageText}
            onChange={(e) => {
              setMessageText(e.target.value);
              if (!e.target.value.trim()) {
                setScreenState('empty');
              } else if (screenState === 'empty') {
                setScreenState('filled');
              }
            }}
            placeholder="Paste WhatsApp order here (English, বাংলা, or हिन्दी)..."
            className="w-full p-3 rounded bg-light-surface-container-lowest border border-light-outline text-light-on-surface font-body text-base leading-6 placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary outline-none"
          />
        </div>

        {/* Empty State Callout */}
        {screenState === 'empty' && (
          <section className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-6 flex flex-col items-center text-center gap-3">
            <span
              className="material-symbols-outlined text-3xl text-light-outline"
              aria-hidden="true"
            >
              content_paste
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-base font-semibold text-light-on-surface">
                No message pasted yet
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                Paste a WhatsApp order, tap the mic to speak in Bengali/Hindi/English, or upload a voice note.
              </p>
            </div>
          </section>
        )}

        {/* Loading State Card */}
        {screenState === 'loading' && (
          <section
            aria-live="polite"
            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col items-center text-center gap-3"
          >
            <span
              className="material-symbols-outlined text-3xl text-light-primary animate-spin"
              aria-hidden="true"
            >
              progress_activity
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-base font-semibold text-light-on-surface">
                {loadingLabel}
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant">
                Checking Geniffy memory and {activeShop.shopName} price list for{' '}
                {selectedCustomer?.name || 'customer'}.
              </p>
            </div>
          </section>
        )}

        {/* Microphone & Audio Upload */}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          onChange={handleAudioFileChange}
          className="hidden"
        />
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={screenState === 'loading'}
            onClick={handleToggleSpeak}
            className={`inline-flex items-center justify-center gap-2 min-h-12 px-3 py-2 rounded border font-label text-[15px] font-semibold transition-colors disabled:opacity-50 ${
              isRecording
                ? 'bg-light-error-container text-light-on-error-container border-light-error'
                : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:bg-light-surface-container-low'
            }`}
          >
            <span
              className={`material-symbols-outlined text-lg ${
                isRecording ? 'text-light-error' : 'text-light-primary'
              }`}
              aria-hidden="true"
            >
              {isRecording ? 'stop_circle' : 'mic'}
            </span>
            <span>
              {isRecording ? `Stop (${formatDuration(recordingSeconds)})` : 'Speak order'}
            </span>
          </button>

          <button
            type="button"
            disabled={screenState === 'loading' || isRecording}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 min-h-12 px-3 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-[15px] font-semibold hover:bg-light-surface-container-low transition-colors disabled:opacity-50"
          >
            <span
              className="material-symbols-outlined text-lg text-light-primary"
              aria-hidden="true"
            >
              audio_file
            </span>
            <span>Audio file</span>
          </button>
        </div>

        {/* Primary Draft Order CTA */}
        <button
          type="button"
          disabled={ctaDisabled}
          onClick={handleDraftOrder}
          className="inline-flex items-center justify-center gap-2 min-h-14 w-full px-6 py-3 rounded bg-light-primary text-light-on-primary font-label text-[15px] font-semibold hover:bg-light-on-primary-container disabled:opacity-50 disabled:pointer-events-none transition-colors"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">
            receipt_long
          </span>
          <span>Draft order</span>
        </button>
      </div>

      <AddCustomerModal
        open={addCustomerOpen}
        onClose={() => setAddCustomerOpen(false)}
        onCreated={(created) => setSelectedCustomerId(created.id)}
      />
    </AppShell>
  );
}
