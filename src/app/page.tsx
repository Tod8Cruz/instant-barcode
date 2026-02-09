'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { saveVideo, getVideos, deleteVideo, createVideoURL, revokeVideoURL, VideoRecord } from '@/lib/videoStorage';

export default function Home() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const barcodeBufferRef = useRef<string>('');
  const barcodeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [currentBarcodeId, setCurrentBarcodeId] = useState<string | null>(null);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [status, setStatus] = useState<string>('바코드를 스캔하면 녹화가 시작됩니다');
  const [cameraReady, setCameraReady] = useState(false);
  const [playingVideoUrl, setPlayingVideoUrl] = useState<string | null>(null);

  // 카메라 초기화
  useEffect(() => {
    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setCameraReady(true);
          setStatus('바코드를 스캔하면 녹화가 시작됩니다');
        }
      } catch (error) {
        console.error('카메라 접근 오류:', error);
        setStatus('카메라 접근에 실패했습니다');
      }
    }
    initCamera();

    return () => {
      if (videoRef.current?.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // 저장된 영상 목록 로드
  useEffect(() => {
    loadVideos();
  }, []);

  const loadVideos = async () => {
    try {
      const savedVideos = await getVideos();
      setVideos(savedVideos.sort((a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ));
    } catch (error) {
      console.error('영상 목록 로드 오류:', error);
    }
  };

  // 녹화 시작
  const startRecording = useCallback((barcodeId: string) => {
    if (!videoRef.current?.srcObject || isRecording) return;

    const stream = videoRef.current.srcObject as MediaStream;
    const mediaRecorder = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp9',
    });

    chunksRef.current = [];

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    mediaRecorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      try {
        await saveVideo(barcodeId, blob);
        setStatus(`영상이 저장되었습니다 (바코드: ${barcodeId})`);
        loadVideos();
      } catch (error) {
        console.error('영상 저장 오류:', error);
        setStatus('영상 저장에 실패했습니다');
      }
      setIsRecording(false);
      setCurrentBarcodeId(null);
    };

    mediaRecorder.start(100);
    mediaRecorderRef.current = mediaRecorder;
    setIsRecording(true);
    setCurrentBarcodeId(barcodeId);
    setStatus(`녹화 중... (바코드: ${barcodeId}) - Enter를 눌러 종료`);
  }, [isRecording]);

  // 녹화 종료
  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
    }
  }, [isRecording]);

  // 키보드 이벤트 처리
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Enter 키: 녹화 종료
      if (event.key === 'Enter') {
        if (isRecording) {
          stopRecording();
        }
        // 바코드 버퍼 클리어
        barcodeBufferRef.current = '';
        if (barcodeTimeoutRef.current) {
          clearTimeout(barcodeTimeoutRef.current);
        }
        return;
      }

      // 숫자 키: 바코드 입력
      if (/^\d$/.test(event.key)) {
        barcodeBufferRef.current += event.key;

        // 이전 타임아웃 클리어
        if (barcodeTimeoutRef.current) {
          clearTimeout(barcodeTimeoutRef.current);
        }

        // 300ms 후에 바코드 처리 (바코드 스캐너는 빠르게 연속 입력)
        barcodeTimeoutRef.current = setTimeout(() => {
          const barcodeId = barcodeBufferRef.current;
          if (barcodeId.length >= 3 && !isRecording) {
            startRecording(barcodeId);
          }
          barcodeBufferRef.current = '';
        }, 300);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (barcodeTimeoutRef.current) {
        clearTimeout(barcodeTimeoutRef.current);
      }
    };
  }, [isRecording, startRecording, stopRecording]);

  // 영상 삭제
  const handleDelete = async (id: string) => {
    try {
      await deleteVideo(id);
      loadVideos();
    } catch (error) {
      console.error('영상 삭제 오류:', error);
    }
  };

  // 영상 재생
  const handlePlay = (video: VideoRecord) => {
    if (playingVideoUrl) {
      revokeVideoURL(playingVideoUrl);
    }
    const url = createVideoURL(video.blob);
    setPlayingVideoUrl(url);
  };

  // 재생 모달 닫기
  const closePlayer = () => {
    if (playingVideoUrl) {
      revokeVideoURL(playingVideoUrl);
      setPlayingVideoUrl(null);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white p-8">
      <h1 className="text-3xl font-bold mb-6 text-center">바코드 영상 녹화</h1>

      {/* 상태 표시 */}
      <div className={`text-center mb-6 p-4 rounded-lg ${
        isRecording ? 'bg-red-600' : 'bg-gray-700'
      }`}>
        <p className="text-lg">{status}</p>
        {isRecording && (
          <div className="mt-2 flex items-center justify-center gap-2">
            <span className="w-3 h-3 bg-red-400 rounded-full animate-pulse"></span>
            <span>REC</span>
          </div>
        )}
      </div>

      {/* 웹캠 뷰어 */}
      <div className="flex justify-center mb-8">
        <div className="relative">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`w-full max-w-2xl rounded-lg ${
              isRecording ? 'ring-4 ring-red-500' : ''
            }`}
          />
          {!cameraReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-800 rounded-lg">
              <p>카메라 로딩 중...</p>
            </div>
          )}
        </div>
      </div>

      {/* 사용 안내 */}
      <div className="max-w-2xl mx-auto mb-8 p-4 bg-gray-800 rounded-lg">
        <h2 className="text-lg font-semibold mb-2">사용 방법</h2>
        <ul className="list-disc list-inside space-y-1 text-gray-300">
          <li>바코드를 스캔하면 자동으로 녹화가 시작됩니다</li>
          <li>Enter 키를 누르면 녹화가 종료됩니다</li>
          <li>녹화된 영상은 아래 목록에서 확인할 수 있습니다</li>
        </ul>
      </div>

      {/* 저장된 영상 목록 */}
      <div className="max-w-4xl mx-auto">
        <h2 className="text-xl font-semibold mb-4">저장된 영상 ({videos.length})</h2>
        {videos.length === 0 ? (
          <p className="text-gray-400">저장된 영상이 없습니다</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((video) => (
              <div
                key={video.id}
                className="bg-gray-800 rounded-lg p-4 flex flex-col gap-3"
              >
                <div>
                  <p className="font-medium">바코드: {video.barcodeId}</p>
                  <p className="text-sm text-gray-400">
                    {new Date(video.createdAt).toLocaleString('ko-KR')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handlePlay(video)}
                    className="flex-1 px-3 py-2 bg-blue-600 hover:bg-blue-700 rounded transition-colors"
                  >
                    재생
                  </button>
                  <button
                    onClick={() => handleDelete(video.id)}
                    className="px-3 py-2 bg-red-600 hover:bg-red-700 rounded transition-colors"
                  >
                    삭제
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 영상 재생 모달 */}
      {playingVideoUrl && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-8"
          onClick={closePlayer}
        >
          <div
            className="relative max-w-4xl w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={closePlayer}
              className="absolute -top-10 right-0 text-white hover:text-gray-300"
            >
              닫기 (X)
            </button>
            <video
              src={playingVideoUrl}
              controls
              autoPlay
              className="w-full rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
