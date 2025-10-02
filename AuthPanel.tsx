import React, { useState } from "react";

const API = "http://localhost:5000";

const AuthPanel: React.FC = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<any>(null);
  const [token, setToken] = useState("");
  const [saveText, setSaveText] = useState("");
  const [dataList, setDataList] = useState<any[]>([]);

  async function register() {
    const res = await fetch(API + "/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    alert(await res.text());
  }

  async function login() {
    const res = await fetch(API + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (data.user) {
      setUser(data.user);
      setToken(data.token);
    } else {
      alert("Login failed");
    }
  }

  async function saveData() {
    if (!user) return alert("Login first");
    const res = await fetch(API + "/data/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, data: saveText })
    });
    alert(await res.text());
  }

  async function loadData() {
    if (!user) return;
    const res = await fetch(API + "/data/" + user.id);
    const data = await res.json();
    setDataList(data);
  }

  return (
    <div style={{border:"1px solid #ddd", padding:"10px", margin:"10px 0"}}>
      <h3>Auth & Data</h3>
      {!user ? (
        <div>
          <input placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} />
          <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
          <button onClick={register}>Register</button>
          <button onClick={login}>Login</button>
        </div>
      ) : (
        <div>
          <p>Logged in as {user.username}</p>
          <textarea value={saveText} onChange={e => setSaveText(e.target.value)} placeholder="Enter data to save"></textarea>
          <button onClick={saveData}>Save</button>
          <button onClick={loadData}>Load</button>
          <ul>
            {dataList.map((d,i)=><li key={i}>{d.data}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
};

export default AuthPanel;
