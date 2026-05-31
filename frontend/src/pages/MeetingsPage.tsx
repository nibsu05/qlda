import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { api } from '../services/api';

type Meeting = {
  id: string;
  title: string;
  scheduledAt: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  location?: string | null;
};

import { useState } from 'react';

export default function MeetingsPage() {
  const { user, logout } = useAuth();
  
  const [showCreate, setShowCreate] = useState(false);
  const [newMeeting, setNewMeeting] = useState({ title: '', scheduledAt: '', location: '' });
  const [isCreating, setIsCreating] = useState(false);

  const q = useQuery({
    queryKey: ['meetings'],
    queryFn: async () => {
      const r = await api.get('/api/meetings');
      return r.data?.data?.meetings as Meeting[];
    }
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMeeting.title || !newMeeting.scheduledAt) {
      alert('Vui lòng nhập đủ tên cuộc họp và thời gian');
      return;
    }
    try {
      setIsCreating(true);
      await api.post('/api/meetings', newMeeting);
      setShowCreate(false);
      setNewMeeting({ title: '', scheduledAt: '', location: '' });
      await q.refetch();
    } catch (err: any) {
      alert('Lỗi tạo lịch họp: ' + err.message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleRename = async (e: React.MouseEvent, id: string, oldTitle: string) => {
    e.preventDefault();
    const newTitle = window.prompt('Nhập tên mới cho cuộc họp:', oldTitle);
    if (!newTitle || newTitle === oldTitle) return;
    try {
      await api.patch(`/api/meetings/${id}`, { title: newTitle });
      await q.refetch();
    } catch (err: any) {
      alert('Lỗi đổi tên: ' + err.message);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault(); // Ngăn chuyển trang
    if (!window.confirm('Bạn có chắc chắn muốn xóa cuộc họp này hoàn toàn?')) return;
    try {
      await api.delete(`/api/meetings/${id}`);
      await q.refetch();
    } catch (err: any) {
      alert('Lỗi xóa cuộc họp: ' + err.message);
    }
  };

  return (
    <div style={{ padding: 16, maxWidth: 1000, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>Lịch họp</h2>
          <div style={{ color: '#666' }}>
            {user?.name} — <b>{user?.role}</b>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(user?.role === 'ADMIN' || user?.role === 'SECRETARIAT') && (
            <button onClick={() => setShowCreate(!showCreate)} style={{ background: '#111827', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>
              + Tạo lịch họp mới
            </button>
          )}
          <button onClick={() => void logout()} style={{ background: '#fff', color: '#111827', border: '1px solid #e5e7eb', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>Đăng xuất</button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} style={{ marginTop: 24, padding: 24, border: '1px solid #e5e7eb', borderRadius: 12, background: '#fff', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)' }}>
          <h3 style={{ marginTop: 0, color: '#111827', fontSize: 18 }}>Tạo cuộc họp mới</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <input 
              placeholder="Tên cuộc họp (vd: Giao ban tuần 19)..." 
              value={newMeeting.title} 
              onChange={e => setNewMeeting({...newMeeting, title: e.target.value})}
              style={{ padding: '10px 12px', borderRadius: 6, border: '1px solid #d1d5db', outline: 'none' }}
            />
            <input 
              type="datetime-local" 
              value={newMeeting.scheduledAt} 
              onChange={e => setNewMeeting({...newMeeting, scheduledAt: e.target.value})}
              style={{ padding: '10px 12px', borderRadius: 6, border: '1px solid #d1d5db', outline: 'none' }}
            />
            <input 
              placeholder="Địa điểm / Phòng họp..." 
              value={newMeeting.location} 
              onChange={e => setNewMeeting({...newMeeting, location: e.target.value})}
              style={{ padding: '10px 12px', borderRadius: 6, border: '1px solid #d1d5db', outline: 'none' }}
            />
            <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
              <button disabled={isCreating} type="submit" style={{ background: '#111827', color: 'white', padding: '8px 24px', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>
                {isCreating ? 'Đang lưu...' : 'Lưu'}
              </button>
              <button type="button" onClick={() => setShowCreate(false)} style={{ background: '#f3f4f6', color: '#374151', padding: '8px 24px', border: '1px solid #e5e7eb', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>
                Hủy
              </button>
            </div>
          </div>
        </form>
      )}

      <div style={{ marginTop: 16 }}>
        {q.isLoading && <div>Đang tải...</div>}
        {q.isError && <div style={{ color: '#b00020' }}>Không tải được danh sách cuộc họp.</div>}
        {q.data && (
          <div style={{ display: 'grid', gap: 12 }}>
            {q.data.map((m) => (
              <Link
                key={m.id}
                to={`/meetings/${m.id}`}
                style={{
                  padding: 16,
                  border: '1px solid #e5e7eb',
                  borderRadius: 12,
                  textDecoration: 'none',
                  color: 'inherit',
                  background: '#fff',
                  boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ fontWeight: 600 }}>{m.title}</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <div style={{ fontSize: 12, color: m.status === 'CANCELLED' ? '#ef4444' : '#666', fontWeight: 'bold' }}>
                      {m.status}
                    </div>
                    {(user?.role === 'ADMIN' || user?.role === 'SECRETARIAT') && (
                      <>
                        <button 
                          onClick={(e) => handleRename(e, m.id, m.title)} 
                          style={{ padding: '4px 8px', background: '#e5e7eb', color: '#374151', border: 'none', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
                        >
                          Đổi tên
                        </button>
                        <button 
                          onClick={(e) => handleDelete(e, m.id)} 
                          style={{ padding: '4px 8px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}
                        >
                          Xóa
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>
                  {new Date(m.scheduledAt).toLocaleString('vi-VN')} — {m.location || '—'}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

