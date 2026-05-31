import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { api } from '../services/api';

type Recording = {
  id: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  createdAt: string;
};

export default function MeetingDetailPage() {
  const { id } = useParams();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<any | null>(null);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Attendees Modal state
  const [showAttendees, setShowAttendees] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [attendeeEdits, setAttendeeEdits] = useState<any[]>([]);
  const [isSavingAttendees, setIsSavingAttendees] = useState(false);
  const [newExternalName, setNewExternalName] = useState('');

  const meetingQ = useQuery({
    queryKey: ['meeting', id],
    queryFn: async () => {
      const r = await api.get(`/api/meetings/${id}`);
      return r.data?.data;
    },
    enabled: !!id
  });

  const recordingsQ = useQuery({
    queryKey: ['recordings', id],
    queryFn: async () => {
      const r = await api.get(`/api/recordings/meetings/${id}`);
      return r.data?.data as Recording[];
    },
    enabled: !!id
  });

  const socketUrl = useMemo(() => import.meta.env.VITE_API_URL || 'http://localhost:3001', []);

  useEffect(() => {
    if (!selectedRecordingId) return;
    const s: Socket = io(socketUrl, { withCredentials: true, transports: ['websocket'] });
    s.on('connect', () => {
      s.emit('join:recording', selectedRecordingId);
    });
    s.on('pipeline:progress', (p) => setProgress(p));
    s.on('pipeline:complete', (p) => setProgress({ ...p, done: true }));
    s.on('pipeline:error', (p) => setProgress({ ...p, error: true }));
    return () => {
      s.disconnect();
    };
  }, [selectedRecordingId, socketUrl]);

  async function onUpload(file: File) {
    if (!id) return;
    setUploading(true);
    setProgress(null);
    try {
      const form = new FormData();
      form.append('audio', file);
      const r = await api.post(`/api/recordings/meetings/${id}/upload`, form, {
        headers: { 'content-type': 'multipart/form-data' }
      });
      const recId = r.data?.data?.recording?.id as string;
      if (recId) setSelectedRecordingId(recId);
      await recordingsQ.refetch();
    } finally {
      setUploading(false);
    }
  }

  async function deleteRecording(recordingId: string) {
    if (!window.confirm('Bạn có chắc chắn muốn xóa ghi âm này? Mọi dữ liệu phiên âm sẽ bị xóa theo.')) return;
    try {
      await api.delete(`/api/recordings/${recordingId}`);
      await recordingsQ.refetch();
    } catch (err: any) {
      alert('Lỗi xóa: ' + err.message);
    }
  }

  async function renameRecording(recordingId: string, oldTitle: string) {
    const newTitle = window.prompt('Nhập tên mới cho bản ghi âm:', oldTitle);
    if (!newTitle || newTitle === oldTitle) return;
    try {
      await api.patch(`/api/recordings/${recordingId}`, { title: newTitle });
      await recordingsQ.refetch();
    } catch (err: any) {
      alert('Lỗi đổi tên: ' + err.message);
    }
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const file = new File([audioBlob], `live_record_${Date.now()}.webm`, { type: 'audio/webm' });
        stream.getTracks().forEach(track => track.stop());
        await onUpload(file);
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      alert('Không thể truy cập microphone!');
      console.error(err);
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }

  async function openAttendeesModal() {
    setShowAttendees(true);
    // Khởi tạo state từ meetingQ
    if (meetingQ.data?.attendees) {
      setAttendeeEdits(meetingQ.data.attendees.map((a: any) => ({
        id: a.userId ? `user-${a.userId}` : `ext-${a.id}`, // unique id for frontend
        userId: a.userId,
        externalName: a.externalName,
        role: a.role,
        name: a.user?.name || a.externalName || 'Unknown'
      })));
    }
    // Fetch users if not fetched
    if (users.length === 0) {
      try {
        const r = await api.get('/api/users');
        setUsers(r.data?.data?.users || []);
      } catch(err) {
        console.error(err);
      }
    }
  }

  async function saveAttendees() {
    setIsSavingAttendees(true);
    try {
      await api.patch(`/api/meetings/${id}`, {
        attendees: attendeeEdits.map(a => ({ 
          userId: a.userId || null, 
          externalName: a.externalName || null,
          role: a.role 
        }))
      });
      await meetingQ.refetch();
      setShowAttendees(false);
    } catch(err: any) {
      alert('Lỗi lưu thành viên: ' + err.message);
    } finally {
      setIsSavingAttendees(false);
    }
  }

  return (
    <div style={{ padding: 16, maxWidth: 1000, margin: '0 auto' }}>
      <Link to="/">← Quay lại</Link>
      <h2 style={{ marginBottom: 0 }}>{meetingQ.data?.title || 'Cuộc họp'}</h2>
      <div style={{ color: '#666', marginTop: 4 }}>
        {meetingQ.data?.scheduledAt ? new Date(meetingQ.data.scheduledAt).toLocaleString('vi-VN') : ''} —{' '}
        {meetingQ.data?.location || '—'}
      </div>

      <div style={{ marginTop: 24, display: 'flex', gap: 12 }}>
        <Link to={`/meetings/${id}/minutes`} style={{ padding: '8px 16px', background: '#111827', color: '#fff', borderRadius: 6, textDecoration: 'none', display: 'inline-block', fontWeight: 500 }}>
          Xem Biên Bản Cuộc Họp
        </Link>
        <button onClick={openAttendeesModal} style={{ padding: '8px 16px', background: '#fff', color: '#111827', borderRadius: 6, border: '1px solid #e5e7eb', cursor: 'pointer', fontWeight: 500 }}>
          Chỉnh sửa thành viên
        </button>
      </div>

      {showAttendees && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999 }}>
          <div style={{ background: '#fff', padding: 24, borderRadius: 12, width: 500, maxWidth: '90%', maxHeight: '80vh', overflow: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Chỉnh sửa thành viên</h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {users.map(u => {
                const currentRole = attendeeEdits.find(a => a.userId === u.id)?.role;
                return (
                  <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #eee' }}>
                    <div>
                      <div style={{ fontWeight: 500 }}>{u.name}</div>
                      <div style={{ fontSize: 12, color: '#666' }}>{u.email}</div>
                    </div>
                    <select
                      value={currentRole || ''}
                      onChange={e => {
                        const newRole = e.target.value;
                        if (!newRole) {
                          setAttendeeEdits(prev => prev.filter(a => a.userId !== u.id));
                        } else {
                          setAttendeeEdits(prev => {
                            const exists = prev.find(a => a.userId === u.id);
                            if (exists) return prev.map(a => a.userId === u.id ? { ...a, role: newRole } : a);
                            return [...prev, { userId: u.id, role: newRole, name: u.name }];
                          });
                        }
                      }}
                      style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #ccc' }}
                    >
                      <option value="">-- Không tham gia --</option>
                      <option value="CHAIR">Chủ tọa (CHAIR)</option>
                      <option value="SECRETARY">Thư ký (SECRETARY)</option>
                      <option value="MEMBER">Thành viên (MEMBER)</option>
                    </select>
                  </div>
                );
              })}
              
              {/* Hiển thị thành viên ngoài hệ thống */}
              {attendeeEdits.filter(a => !a.userId).map(a => (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #eee' }}>
                  <div>
                    <div style={{ fontWeight: 500, color: '#f59e0b' }}>{a.name} <span style={{fontSize: 11, background: '#fef3c7', padding: '2px 4px', borderRadius: 4}}>Khách ngoài</span></div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select
                      value={a.role}
                      onChange={e => setAttendeeEdits(prev => prev.map(p => p.id === a.id ? { ...p, role: e.target.value } : p))}
                      style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #ccc' }}
                    >
                      <option value="CHAIR">Chủ tọa (CHAIR)</option>
                      <option value="SECRETARY">Thư ký (SECRETARY)</option>
                      <option value="MEMBER">Thành viên (MEMBER)</option>
                    </select>
                    <button onClick={() => setAttendeeEdits(prev => prev.filter(p => p.id !== a.id))} style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 4, padding: '4px 8px', cursor: 'pointer' }}>Xóa</button>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input 
                type="text" 
                placeholder="Nhập tên người tham gia ngoài hệ thống..."
                value={newExternalName}
                onChange={e => setNewExternalName(e.target.value)}
                style={{ flex: 1, padding: '8px', borderRadius: 4, border: '1px solid #ccc' }}
              />
              <button 
                onClick={() => {
                  if (!newExternalName.trim()) return;
                  setAttendeeEdits(prev => [...prev, {
                    id: `ext-new-${Date.now()}`,
                    userId: null,
                    externalName: newExternalName.trim(),
                    role: 'MEMBER',
                    name: newExternalName.trim()
                  }]);
                  setNewExternalName('');
                }}
                style={{ padding: '8px 16px', background: '#3b82f6', color: '#fff', borderRadius: 4, border: 'none', cursor: 'pointer' }}
              >
                Thêm khách
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button onClick={() => setShowAttendees(false)} style={{ padding: '8px 24px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontWeight: 500 }}>Hủy</button>
              <button onClick={saveAttendees} disabled={isSavingAttendees} style={{ padding: '8px 24px', borderRadius: 6, border: 'none', background: '#111827', color: '#fff', cursor: 'pointer', fontWeight: 500 }}>
                {isSavingAttendees ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ marginTop: 24, padding: 24, border: '1px solid #e5e7eb', borderRadius: 12, background: '#fff', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <div style={{ fontWeight: 600, fontSize: 16 }}>Upload bản ghi âm</div>
          <label>
            <input
              type="file"
              accept="audio/*,video/webm"
              disabled={uploading || isRecording}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onUpload(f);
              }}
              style={{ padding: '6px', border: '1px solid #e5e7eb', borderRadius: 6 }}
            />
          </label>
        </div>
        
        <div style={{ marginTop: 16, padding: 16, background: isRecording ? '#fef2f2' : '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ fontWeight: 500, color: '#374151' }}>Hoặc ghi âm trực tiếp</div>
          {!isRecording ? (
            <button onClick={startRecording} disabled={uploading} style={{ background: '#ef4444', color: '#fff', border: 'none', padding: '8px 24px', borderRadius: 20, cursor: 'pointer', fontWeight: 500 }}>
              ● Ghi âm
            </button>
          ) : (
            <button onClick={stopRecording} style={{ background: '#111827', color: '#fff', border: 'none', padding: '8px 24px', borderRadius: 20, cursor: 'pointer', animation: 'pulse 1.5s infinite', fontWeight: 500 }}>
              ■ Dừng ({chunksRef.current.length * 1}s)
            </button>
          )}
        </div>

        {uploading && <div style={{ marginTop: 8 }}>Đang upload và xử lý...</div>}
        {progress && (
          <div style={{ marginTop: 8, fontSize: 13 }}>
            <div>
              Bước: <b>{progress.step}</b> — {progress.stepLabel} ({progress.percent}%)
            </div>
            <div>Trạng thái: {progress.status || (progress.done ? 'completed' : '')}</div>
            {progress.error && <div style={{ color: '#b00020' }}>Lỗi: {progress.message}</div>}
          </div>
        )}
      </div>

      <div style={{ marginTop: 32 }}>
        <h3 style={{ borderBottom: '1px solid #e5e7eb', paddingBottom: 8, marginBottom: 16 }}>Danh sách ghi âm</h3>
        {recordingsQ.data?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {recordingsQ.data.map((r) => (
              <div
                key={r.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: 16,
                  border: '1px solid #e5e7eb',
                  borderRadius: 12,
                  background: '#fff',
                  boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)'
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{r.title || r.id}</div>
                  <div style={{ fontSize: 13, color: '#6b7280', marginTop: 4 }}>{new Date(r.createdAt).toLocaleString('vi-VN')}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 'bold', color: r.status === 'COMPLETED' ? '#10b981' : '#f59e0b', marginRight: 8 }}>{r.status}</span>
                  <Link to={`/recordings/${r.id}/transcript`} style={{ padding: '6px 12px', background: '#fff', color: '#374151', border: '1px solid #e5e7eb', borderRadius: 6, textDecoration: 'none', fontSize: 13, fontWeight: 500 }}>
                    Transcript
                  </Link>
                  <button onClick={() => renameRecording(r.id, r.title || r.id)} style={{ padding: '6px 12px', background: '#fff', color: '#374151', border: '1px solid #e5e7eb', borderRadius: 6, fontSize: 13, cursor: 'pointer', fontWeight: 500 }}>
                    Đổi tên
                  </button>
                  <button onClick={() => deleteRecording(r.id)} style={{ padding: '6px 12px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 6, fontSize: 13, cursor: 'pointer', fontWeight: 500 }}>
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>Chưa có recording.</div>
        )}
      </div>
    </div>
  );
}

