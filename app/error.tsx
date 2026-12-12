"use client";

import { useEffect } from "react";

const LAST_CLIENT_ERROR_KEY="flick-strike-last-client-error-v1";

export default function GameError({error,reset}:{error:Error&{digest?:string};reset:()=>void}){
  useEffect(()=>{try{sessionStorage.setItem(LAST_CLIENT_ERROR_KEY,(error.message||"게임 화면 오류").replace(/\s+/g," ").slice(0,120))}catch{void 0}},[error]);
  return <main className="game-error-screen" role="alert">
    <p>FLICK / STRIKE</p>
    <h1>게임 화면을 복구할게요.</h1>
    <span>진행 중 오류가 기록되었습니다. 다시 시도하면 안정 모드가 적용됩니다.</span>
    <button onClick={reset}>다시 불러오기</button>
    <button className="is-secondary" onClick={()=>location.assign("/")}>메인으로</button>
  </main>;
}
