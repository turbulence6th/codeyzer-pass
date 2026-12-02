import { useState } from 'react';
import { createRoot } from 'react-dom/client';

// React kontrollü giriş formu: değer React durumundan gelir, durum sadece onChange ile değişir.
function ReactGiris() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [renders, setRenders] = useState(0);
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <input name="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
      <input type="password" name="password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <button type="button" id="yenile" onClick={() => setRenders(renders + 1)}>
        Yeniden çiz
      </button>
      <output id="durum">{`${username}|${password}`}</output>
    </form>
  );
}

createRoot(document.getElementById('kok') as HTMLElement).render(<ReactGiris />);
