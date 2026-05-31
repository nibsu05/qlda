import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { useState, useRef, useEffect } from 'react';
import { api } from '../services/api';
import { useAuth } from '../contexts/auth';

export default function MinutesPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [content, setContent] = useState('');
  const [signature, setSignature] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const meetingQ = useQuery({
    queryKey: ['meeting', id],
    queryFn: async () => {
      const r = await api.get(`/api/meetings/${id}`);
      return r.data?.data;
    },
    enabled: !!id
  });

  const minutesQ = useQuery({
    queryKey: ['minutes', id],
    queryFn: async () => {
      const r = await api.get(`/api/minutes/meetings/${id}`);
      return r.data?.data;
    },
    enabled: !!id,
    retry: false
  });

  // Auto set content when data is loaded
  useEffect(() => {
    if (minutesQ.data?.contentJson) {
      setContent(String(minutesQ.data.contentJson));
    } else if (minutesQ.data) {
      // Init draft content from AI
      let html = '';
      if (minutesQ.data.aiSummary) html += `<h3>Tóm tắt</h3><p>${minutesQ.data.aiSummary}</p>`;
      if (minutesQ.data.aiDecisions?.length) {
        html += `<h3>Quyết định</h3><ul>${minutesQ.data.aiDecisions.map((d: any) => `<li>${d}</li>`).join('')}</ul>`;
      }
      if (minutesQ.data.aiActionItems?.length) {
        html += `<h3>Nhiệm vụ</h3><ul>${minutesQ.data.aiActionItems.map((a: any) => `<li>${a.task || a.content} - ${a.assignee || a.owner}</li>`).join('')}</ul>`;
      }
      setContent(html);
    }
  }, [minutesQ.data]);

  const saveDraft = useMutation({
    mutationFn: async () => {
      return api.put(`/api/minutes/meetings/${id}`, {
        contentJson: content
      });
    },
    onSuccess: () => {
      alert('Đã lưu nháp biên bản!');
      minutesQ.refetch();
    },
    onError: (err: any) => alert('Lỗi lưu nháp: ' + (err.response?.data?.error || err.message))
  });

  const submitApproval = useMutation({
    mutationFn: async () => {
      // 1. Luôn lưu nội dung hiện tại trước khi trình duyệt
      await api.put(`/api/minutes/meetings/${id}`, {
        contentJson: content
      });

      // 2. Lấy danh sách ID của lãnh đạo để gửi duyệt
      const approverIds = [user?.id]; // Fake gửi cho chính mình để test
      return api.post(`/api/minutes/meetings/${id}/submit`, { approverIds });
    },
    onSuccess: () => {
      alert('Đã trình phê duyệt thành công!');
      minutesQ.refetch();
    },
    onError: (err: any) => alert('Lỗi trình duyệt: ' + (err.response?.data?.error || err.message))
  });

  const approveMinutes = useMutation({
    mutationFn: async (minutesId: string) => {
      return api.post(`/api/minutes/${minutesId}/approve`, { signatureData: signature });
    },
    onSuccess: () => {
      alert('Đã ký duyệt thành công!');
      minutesQ.refetch();
    },
    onError: (err: any) => alert('Lỗi ký duyệt: ' + (err.response?.data?.error || err.message))
  });

  const drawStart = (e: React.MouseEvent | React.TouchEvent) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ('clientX' in e ? e.clientX : e.touches[0].clientX) - rect.left;
    const y = ('clientY' in e ? e.clientY : e.touches[0].clientY) - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
    
    // Add event listeners for drawing
    const onMove = (ev: MouseEvent | TouchEvent) => {
      ev.preventDefault();
      const clientX = 'clientX' in ev ? ev.clientX : ev.touches[0].clientX;
      const clientY = 'clientY' in ev ? ev.clientY : ev.touches[0].clientY;
      ctx.lineTo(clientX - rect.left, clientY - rect.top);
      ctx.stroke();
    };
    
    const onEnd = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('mouseup', onEnd);
      document.removeEventListener('touchend', onEnd);
      setSignature(canvasRef.current!.toDataURL());
    };
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchend', onEnd);
  };

  const generateFromTemplate = async () => {
    try {
      setIsGenerating(true);
      // 1. Fetch recordings for this meeting
      const recRes = await api.get(`/api/recordings/meetings/${id}`);
      const recordings = recRes.data?.data || [];
      if (recordings.length === 0) {
        alert('Không tìm thấy bản ghi âm nào cho cuộc họp này.');
        setIsGenerating(false);
        return;
      }
      
      // Get the latest recording
      const latestRecording = recordings[0];
      
      // 2. Fetch transcript segments
      const transRes = await api.get(`/api/transcripts/recordings/${latestRecording.id}`);
      const segments = transRes.data?.data?.segments || [];
      
      if (segments.length === 0) {
        alert('Bản ghi âm chưa có nội dung phiên âm (transcript).');
        setIsGenerating(false);
        return;
      }
      
      const transcriptText = segments.map((s: any) => `${s.speakerName || s.speakerLabel}: ${s.text}`).join('\n');
      
      // 3. Fetch template
      const tplRes = await fetch('/minutes-template.txt');
      const templateContent = await tplRes.text();
      
      // 4. Call Ollama
      const prompt = `${templateContent}\n\nNỘI DUNG CUỘC HỌP (TRANSCRIPT):\n${transcriptText}`;
      
      const ollamaRes = await fetch('http://localhost:11434/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'qwen2.5:0.5b', // Or another model
          prompt: prompt,
          stream: false
        })
      });
      
      if (!ollamaRes.ok) {
        throw new Error('Không thể kết nối đến Ollama. Hãy chắc chắn Ollama đang chạy ở port 11434.');
      }
      
      const ollamaData = await ollamaRes.json();
      let generatedHtml = ollamaData.response;
      
      // Xử lý loại bỏ markdown nếu AI tự bọc vào
      if (generatedHtml.includes('```')) {
        generatedHtml = generatedHtml.replace(/```html|```/g, '').trim();
      }
      
      setContent(generatedHtml);
      
    } catch (err: any) {
      console.error(err);
      alert('Lỗi tạo biên bản: ' + err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  if (minutesQ.isLoading || meetingQ.isLoading) return <div style={{ padding: 16 }}>Đang tải...</div>;
  
  // Dù có lỗi (chưa có biên bản trên DB) thì vẫn hiển thị giao diện để user tự tạo
  const minutes = minutesQ.data || { status: 'DRAFT', approvals: [] };
  const isEditable = minutes.status === 'DRAFT' || minutes.status === 'REJECTED';
  const myPendingApproval = minutes.approvals?.find((a: any) => a.approverId === user?.id && a.status === 'PENDING');

  const handleExportPDF = () => {
    try {
      const element = document.createElement('div');
      element.innerHTML = content || '';
      element.style.padding = '20px';
      element.style.fontFamily = '"Times New Roman", Times, serif';
      element.style.fontSize = '14px';
      element.style.lineHeight = '1.5';
      
      // Chữ ký
      if (minutes.approvals && minutes.approvals.length > 0) {
        const sigDiv = document.createElement('div');
        sigDiv.style.marginTop = '40px';
        sigDiv.style.display = 'flex';
        sigDiv.style.justifyContent = 'space-around';
        
        minutes.approvals.forEach((appr: any) => {
          if (appr.signatureData && appr.status === 'APPROVED') {
            const wrap = document.createElement('div');
            wrap.style.textAlign = 'center';
            wrap.innerHTML = `
              <div><b>Đã ký duyệt</b></div>
              <img src="${appr.signatureData}" style="height: 80px; margin-top: 10px; margin-bottom: 10px;"/>
              <div><b>${appr.approver?.name || ''}</b></div>
              <div style="font-size: 12px; margin-top: 4px;">${new Date(appr.approvedAt).toLocaleString('vi-VN')}</div>
            `;
            sigDiv.appendChild(wrap);
          }
        });
        element.appendChild(sigDiv);
      }

      const opt = {
        margin:       15,
        filename:     `Bien_ban_${meetingQ.data?.title || minutes.id}.pdf`,
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2 },
        jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
      };

      // @ts-ignore
      if (window.html2pdf) {
        // @ts-ignore
        window.html2pdf().from(element).set(opt).save();
      } else {
        alert('Thư viện tạo PDF chưa được tải xong, vui lòng thử lại.');
      }
    } catch (err: any) {
      alert('Lỗi xuất PDF: ' + err.message);
    }
  };

  return (
    <div style={{ padding: 16, maxWidth: 1000, margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link to={`/meetings/${id}`}>← Quay lại cuộc họp</Link>
        <div style={{ fontSize: 14, fontWeight: 'bold' }}>
          Trạng thái: {minutes.status}
        </div>
      </div>
      
      <h2 style={{ marginBottom: 8 }}>Biên bản: {meetingQ.data?.title}</h2>
      
      <div style={{ display: 'flex', gap: 24, flex: 1, minHeight: 0, marginTop: 16 }}>
        {/* Editor / Viewer */}
        <div style={{ flex: 2, display: 'flex', flexDirection: 'column', border: '1px solid #e5e7eb', borderRadius: 12, padding: 24, background: '#fff', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' }}>
          <h3 style={{ marginTop: 0 }}>Nội dung biên bản</h3>
          {isEditable ? (
            <textarea
              style={{ 
                flex: 1, 
                width: '100%', 
                resize: 'none', 
                padding: 16, 
                marginTop: 8, 
                fontFamily: '"Courier New", Courier, monospace', 
                fontSize: '13px',
                border: '1px solid #d1d5db', 
                borderRadius: 8, 
                outline: 'none',
                lineHeight: '1.5',
                background: '#fafafa'
              }}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nhập nội dung biên bản (HTML hoặc text)..."
            />
          ) : (
            <div 
              style={{ 
                flex: 1, 
                overflow: 'auto', 
                padding: '40px', 
                background: '#fff', 
                border: '1px solid #e5e7eb', 
                borderRadius: 8, 
                marginTop: 8,
                boxShadow: 'inset 0 2px 4px 0 rgba(0, 0, 0, 0.05)'
              }}
              dangerouslySetInnerHTML={{ __html: content || '<p>Trống</p>' }}
            />
          )}
          
          {isEditable && (
            <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
              <button disabled={saveDraft.isPending} onClick={() => saveDraft.mutate()} style={{ padding: '8px 16px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>Lưu nháp</button>
              <button 
                disabled={isGenerating} 
                onClick={generateFromTemplate} 
                style={{ 
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  background: isGenerating ? '#e5e7eb' : '#f3f4f6', 
                  color: '#111827',
                  padding: '8px 16px',
                  borderRadius: '6px',
                  border: '1px solid #e5e7eb',
                  fontWeight: 500,
                  cursor: isGenerating ? 'not-allowed' : 'pointer'
                }}
              >
                {isGenerating ? (
                  <><span>⏳</span> Đang tạo...</>
                ) : (
                  'Tạo Biên Bản'
                )}
              </button>
              <button disabled={submitApproval.isPending} onClick={() => submitApproval.mutate()} style={{ background: '#111827', color: 'white', padding: '8px 16px', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}>
                Trình phê duyệt
              </button>
            </div>
          )}
        </div>
        
        {/* Approvals */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, border: '1px solid #e5e7eb', borderRadius: 12, padding: 24, overflow: 'auto', background: '#fff', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' }}>
          <h3 style={{ marginTop: 0 }}>Danh sách phê duyệt</h3>
          {minutes.approvals?.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {minutes.approvals.map((appr: any) => (
                <div key={appr.id} style={{ border: '1px solid #e5e7eb', padding: 12, borderRadius: 8, background: '#f9fafb' }}>
                  <div style={{ fontWeight: 600, color: '#111827' }}>{appr.approver?.name}</div>
                  <div style={{ fontSize: 13, color: appr.status === 'APPROVED' ? '#10b981' : appr.status === 'REJECTED' ? '#ef4444' : '#f59e0b', marginTop: 4, fontWeight: 500 }}>
                    Trạng thái: {appr.status}
                  </div>
                  {appr.signatureData && (
                    <img src={appr.signatureData} alt="Signature" style={{ height: 60, marginTop: 8, border: '1px solid #e5e7eb', borderRadius: 4, background: '#fff' }} />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 14, color: '#666' }}>Chưa có yêu cầu phê duyệt.</div>
          )}

          {myPendingApproval && (
            <div style={{ marginTop: 'auto', borderTop: '1px solid #eee', paddingTop: 16 }}>
              <h4>Bạn cần phê duyệt biên bản này</h4>
              <div style={{ fontSize: 12, color: '#666', marginBottom: 8 }}>Vẽ chữ ký của bạn:</div>
              <canvas 
                ref={canvasRef} 
                width={200} 
                height={100} 
                style={{ border: '1px dashed #ccc', cursor: 'crosshair', background: '#fff' }}
                onMouseDown={drawStart}
                onTouchStart={drawStart}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button 
                  onClick={() => {
                    const ctx = canvasRef.current?.getContext('2d');
                    ctx?.clearRect(0, 0, 200, 100);
                    setSignature('');
                  }}
                  style={{ fontSize: 12 }}
                >
                  Xóa chữ ký
                </button>
                <button 
                  disabled={!signature || approveMinutes.isPending}
                  onClick={() => approveMinutes.mutate(minutes.id)}
                  style={{ background: '#10b981', color: '#fff', fontSize: 12, flex: 1 }}
                >
                  Ký duyệt
                </button>
              </div>
            </div>
          )}

          {minutes.status === 'APPROVED' && (
            <div style={{ marginTop: 'auto', borderTop: '1px solid #e5e7eb', paddingTop: 16 }}>
              <button 
                onClick={handleExportPDF}
                style={{ width: '100%', display: 'block', textAlign: 'center', padding: '8px 16px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 500 }}
              >
                Xuất PDF Biên Bản
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
