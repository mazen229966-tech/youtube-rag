from types import SimpleNamespace
from unittest.mock import patch
import chromadb
import pytest
from fastapi.testclient import TestClient
import main

client = TestClient(main.app)

@pytest.mark.parametrize('url, expected', [
    ('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=20', 'dQw4w9WgXcQ'),
    ('https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'),
    ('https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'),
])
def test_urls(url, expected):
    assert main.extract_video_id(url) == expected

@pytest.mark.parametrize('url', ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'https://evil.test/dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtu.be/no'])
def test_bad_urls(url):
    assert client.post('/api/ingest', json={'url':url}).status_code == 400

def test_chunks():
    snippets = [SimpleNamespace(text='hello one', start=1), SimpleNamespace(text='two two', start=4), SimpleNamespace(text='three three', start=8)]
    chunks = main.create_chunks(snippets, max_chars=18, overlap=8)
    assert [c['text'] for c in chunks] == ['hello one two two', 'two two three three']
    assert chunks[1]['start'] == 4

def test_ingest_chat_and_isolation(tmp_path, monkeypatch):
    col = chromadb.PersistentClient(path=str(tmp_path)).get_or_create_collection('test_transcripts', embedding_function=None)
    monkeypatch.setattr(main, 'collection', lambda: col)
    monkeypatch.setattr(main, 'embed', lambda texts: [[1.0, 0.0] for _ in texts])
    monkeypatch.setattr(main, 'transcript_for', lambda _: [SimpleNamespace(text='This is the video transcript.', start=12)])
    monkeypatch.setenv('GROQ_API_KEY', 'test-key')
    answer = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='الإجابة [1]'))])
    mock = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **kw: answer)))
    monkeypatch.setattr(main, 'Groq', lambda **kw: mock)
    r = client.post('/api/ingest', json={'url':'https://youtu.be/dQw4w9WgXcQ'})
    assert r.status_code == 200, r.text
    assert r.json()['chunks'] == 1
    r = client.post('/api/chat', json={'video_id':'dQw4w9WgXcQ','question':'ما المحتوى؟'})
    assert r.status_code == 200, r.text
    assert r.json()['answer'] == 'الإجابة [1]'
    assert r.json()['sources'][0]['start'] == 12
    assert 't=12s' in r.json()['sources'][0]['url']
    r = client.post('/api/chat', json={'video_id':'abcdefghijk','question':'ما المحتوى؟'})
    assert r.status_code == 404
    # Re-ingesting the same video does not duplicate results.
    assert client.post('/api/ingest', json={'url':'https://youtu.be/dQw4w9WgXcQ'}).status_code == 200
    assert col.count() == 1

def test_missing_key(monkeypatch):
    monkeypatch.delenv('GROQ_API_KEY', raising=False)
    response = client.post('/api/chat', json={'video_id':'dQw4w9WgXcQ','question':'hello'})
    assert response.status_code == 503

def test_health():
    assert client.get('/api/health').json()['status'] == 'ok'
