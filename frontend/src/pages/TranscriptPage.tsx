import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../services/api';

type Segment = {
  id: string;
  speakerLabel: string;
  speakerName?: string | null;
  startSeconds: number;
  endSeconds: number;
  text: string;
};

type Speaker = { label: string; name: string | null };

export default function TranscriptPage() {
  const { recordingId } = useParams();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [mappings, setMappings] = useState<Record<string, string>>({});

  const transcriptQ = useQuery({
    queryKey: ['transcript', recordingId],
    queryFn: async () => {
      const r = await api.get(`/api/transcripts/recordings/${recordingId}`);
      return r.data?.data as {
        recording: { id: string; meetingId: string; audioUrl: string | null };
        segments: Segment[];
        speakers: Speaker[];
      };
    },
    enabled: !!recordingId
  });

  const meetingQ = useQuery({
    queryKey: ['meeting', transcriptQ.data?.recording.meetingId],
    queryFn: async () => {
      const id = transcriptQ.data!.recording.meetingId;
      const r = await api.get(`/api/meetings/${id}`);
      return r.data?.data as any;
    },
    enabled: !!transcriptQ.data?.recording.meetingId
  });

  const saveMap = useMutation({
    mutationFn: async () => {
      const list = Object.entries(mappings)
        .filter(([, name]) => name)
        .map(([label, name]) => ({ label, name }));
      return api.patch(`/api/transcripts/recordings/${recordingId}/speakers`, { mappings: list });
    },
    onSuccess: () => transcriptQ.refetch()
  });

  const segments = transcriptQ.data?.segments ?? [];
  const speakers = transcriptQ.data?.speakers ?? [];
  const attendees: Array<any> = meetingQ.data?.attendees ?? [];
  const attendeeNames = attendees.map((a) => a.user?.name || a.externalName).filter(Boolean);

  const activeIdx = useMemo(() => {
    const t = currentTime;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (t >= s.startSeconds && t < s.endSeconds) return i;
    }
    return -1;
  }, [currentTime, segments]);

  function seekTo(sec: number) {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = sec;
    void a.play().catch(() => {});
  }

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: 12, borderBottom: '1px solid #eee', display: 'flex', gap: 12, alignItems: 'center' }}>
        <Link to="/">Trang chủ</Link>
        {transcriptQ.data?.recording.meetingId && <Link to={`/meetings/${transcriptQ.data.recording.meetingId}`}>Quay lại cuộc họp</Link>}
        <div style={{ marginLeft: 'auto', fontSize: 12, color: '#666' }}>
          Recording: <span style={{ fontFamily: 'monospace' }}>{recordingId}</span>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '360px 1fr', minHeight: 0 }}>
        {/* Left: Audio + mapping */}
        <div style={{ borderRight: '1px solid #eee', padding: 12, minHeight: 0, overflow: 'auto' }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>Audio</div>
          {transcriptQ.data?.recording.audioUrl ? (
            <audio
              ref={audioRef}
              controls
              src={transcriptQ.data.recording.audioUrl}
              style={{ width: '100%' }}
              onTimeUpdate={(e) => setCurrentTime((e.target as HTMLAudioElement).currentTime)}
            />
          ) : (
            <div style={{ color: '#b00020', fontSize: 13 }}>
              Không có audio để phát (có thể đã bị xóa theo zero-retention).
            </div>
          )}

          <div style={{ marginTop: 16, fontWeight: 700 }}>Gán tên người nói</div>
          <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
            Chọn tên cho từng label để áp dụng cho toàn bộ transcript.
          </div>

          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            {speakers.map((sp) => (
              <div key={sp.label} style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ fontFamily: 'monospace' }}>{sp.label}</div>
                  <div style={{ fontSize: 12, color: '#666' }}>{sp.name ? `Hiện tại: ${sp.name}` : 'Chưa gán'}</div>
                </div>
                <select
                  value={mappings[sp.label] ?? ''}
                  onChange={(e) => setMappings((m) => ({ ...m, [sp.label]: e.target.value }))}
                >
                  <option value="">— Chọn tên —</option>
                  {attendeeNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <button
            style={{ marginTop: 12, width: '100%', padding: 10 }}
            disabled={saveMap.isPending || !Object.keys(mappings).length}
            onClick={() => saveMap.mutate()}
          >
            {saveMap.isPending ? 'Đang lưu...' : 'Lưu gán tên'}
          </button>
        </div>

        {/* Right: Transcript */}
        <div style={{ padding: 12, minHeight: 0, overflow: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
            <div style={{ fontWeight: 700 }}>Transcript</div>
            <div style={{ fontSize: 12, color: '#666' }}>Time: {currentTime.toFixed(1)}s</div>
          </div>

          {transcriptQ.isLoading && <div style={{ marginTop: 12 }}>Đang tải transcript...</div>}
          {transcriptQ.isError && <div style={{ marginTop: 12, color: '#b00020' }}>Không tải được transcript.</div>}

          <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
            {segments.map((s, idx) => {
              const active = idx === activeIdx;
              const speaker = s.speakerName || s.speakerLabel;
              return (
                <button
                  key={s.id}
                  onClick={() => seekTo(s.startSeconds)}
                  style={{
                    textAlign: 'left',
                    padding: 10,
                    borderRadius: 12,
                    border: `1px solid ${active ? '#3b82f6' : '#eee'}`,
                    background: active ? 'rgba(59,130,246,0.08)' : 'white',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ fontWeight: 700 }}>{speaker}</div>
                    <div style={{ fontSize: 12, color: '#666' }}>
                      {s.startSeconds.toFixed(1)}–{s.endSeconds.toFixed(1)}s
                    </div>
                  </div>
                  <div style={{ marginTop: 6, lineHeight: 1.4 }}>{s.text}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

