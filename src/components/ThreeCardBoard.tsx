"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Card, LiftPreview } from "@/lib/room";

type BoardCard = Card & { label: string; color: string; mine: boolean };
type Props = {
  cards: BoardCard[];
  lift: LiftPreview | null;
  grabOffset: { x: number; y: number } | null;
  surfaceColor: string;
  onRendererReady: (ready: boolean) => void;
};

function blendHex(foreground: string, background: string, amount: number) {
  const a = Number.parseInt(foreground.slice(1), 16);
  const b = Number.parseInt(background.slice(1), 16);
  return `#${[16, 8, 0].map((shift) => Math.round(((b >> shift) & 255) + (((a >> shift) & 255) - ((b >> shift) & 255)) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function makeTexture(item: BoardCard, order: number, surfaceColor: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = blendHex(item.color, surfaceColor, 0.14);
  ctx.fillRect(0, 0, 256, 384);
  if (item.mine) { ctx.strokeStyle = "#c45337"; ctx.lineWidth = 6; ctx.strokeRect(2, 2, 252, 380); }
  ctx.strokeStyle = item.color; ctx.lineWidth = 5; ctx.strokeRect(9, 9, 238, 366);
  ctx.strokeStyle = surfaceColor; ctx.lineWidth = 2; ctx.strokeRect(23, 23, 210, 338);
  ctx.fillStyle = item.color; ctx.fillRect(24, 24, 9, 336);
  ctx.fillStyle = "#77776d"; ctx.font = "500 14px sans-serif"; ctx.fillText(String(order).padStart(2, "0"), 30, 45);
  ctx.save(); ctx.translate(128, 192); ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = item.faceUp ? "#c45337" : blendHex(item.color, "#000000", 0.4); ctx.strokeStyle = surfaceColor; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(-165, -43, 330, 86, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fffdf8"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  let size = item.faceUp ? 72 : 56; ctx.font = `800 ${size}px sans-serif`; ctx.shadowColor = "#0008"; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  while (ctx.measureText(item.label).width > 330 && size > 18) { size--; ctx.font = `800 ${size}px sans-serif`; }
  ctx.fillText(item.label, 0, 0, 330); ctx.restore();
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

export default function ThreeCardBoard({ cards, lift, grabOffset, surfaceColor, onRendererReady }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const cardDataRef = useRef(cards);
  const liftRef = useRef(lift);
  const grabOffsetRef = useRef(grabOffset);
  const cardMeshesRef = useRef(new Map<string, THREE.Mesh>());
  const textureRef = useRef(new Map<string, THREE.CanvasTexture>());
  const textureSignatureRef = useRef(new Map<string, string>());
  useEffect(() => { cardDataRef.current = cards; }, [cards]);
  useEffect(() => { liftRef.current = lift; }, [lift]);
  useEffect(() => { grabOffsetRef.current = grabOffset; }, [grabOffset]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" }); }
    catch { onRendererReady(false); return; }
    onRendererReady(true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setClearColor(0, 0);
    const canvas = renderer.domElement; canvas.setAttribute("aria-hidden", "true"); host.appendChild(canvas);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000); camera.position.z = 500;
    const cardGeometry = new THREE.BoxGeometry(92, 138, 5);
    const edge = new THREE.MeshBasicMaterial({ color: 0xc45337 });
    const shadowGeometry = new THREE.PlaneGeometry(100, 135);
    const shadows = new Map<string, THREE.Mesh>();
    let width = 1; let height = 1; let frame = 0;
    const resize = () => {
      width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
      camera.left = -width / 2; camera.right = width / 2; camera.top = height / 2; camera.bottom = -height / 2;
      camera.updateProjectionMatrix(); renderer.setSize(width, height, false);
    };
    resize(); const observer = new ResizeObserver(resize); observer.observe(host);
    const animate = () => {
      const data = cardDataRef.current;
      const row = host.parentElement?.querySelector(".card-row");
      const cardElements = row?.querySelectorAll<HTMLElement>(".number-card");
      const rowRect = row?.getBoundingClientRect(); const hostRect = host.getBoundingClientRect();
      const rowLeft = rowRect ? rowRect.left - hostRect.left : 0;
      const rowTop = rowRect ? rowRect.top - hostRect.top : 0;
      const rowWidth = rowRect?.width ?? width; const rowHeight = rowRect?.height ?? height;
      data.forEach((item, index) => {
        let mesh = cardMeshesRef.current.get(item.id);
        if (!mesh) {
          const material = [edge, edge, edge, edge, new THREE.MeshBasicMaterial({ color: 0xfffdf8 }), new THREE.MeshBasicMaterial({ color: 0xfffdf8 })];
          mesh = new THREE.Mesh(cardGeometry, material); mesh.userData.cardId = item.id;
          mesh.position.z = 0; scene.add(mesh); cardMeshesRef.current.set(item.id, mesh);
          const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.13 });
          const shadow = new THREE.Mesh(shadowGeometry, shadowMat); shadow.position.z = -4; scene.add(shadow); shadows.set(item.id, shadow);
        }
        const elementRect = cardElements?.[index]?.getBoundingClientRect();
        const elementWidth = elementRect?.width ?? Math.min(145, rowWidth / Math.max(data.length, 1));
        const elementHeight = elementRect?.height ?? Math.min(153, rowHeight - 18);
        const scaleX = elementWidth / 92;
        const scaleY = elementHeight / 138;
        const active = liftRef.current?.cardId === item.id ? liftRef.current : null;
        const layoutX = elementRect ? elementRect.left + elementWidth / 2 - hostRect.left - width / 2 : rowLeft + rowWidth / 2 - width / 2;
        const layoutY = elementRect ? height / 2 - (elementRect.top + elementHeight / 2 - hostRect.top) : height / 2 - rowTop - rowHeight / 2;
        const targetX = active ? active.x * width - width / 2 - (grabOffsetRef.current?.x ?? 0) : layoutX;
        const targetY = active ? height / 2 - active.y * height + 64 : layoutY;
        mesh.position.x += (targetX - mesh.position.x) * (active ? 0.22 : 0.28);
        mesh.position.y += (targetY - mesh.position.y) * 0.28;
        mesh.position.z += ((active ? 18 : 0) - mesh.position.z) * 0.25;
        mesh.rotation.z += ((active ? -0.04 : 0) - mesh.rotation.z) * 0.2;
        mesh.scale.set(scaleX, scaleY, 1);
        const shadow = shadows.get(item.id); if (shadow) { shadow.position.x = mesh.position.x; shadow.position.y = mesh.position.y - 8 * scaleY; shadow.scale.set(scaleX, scaleY * 0.26, 1); (shadow.material as THREE.MeshBasicMaterial).opacity = active ? 0.2 : 0.12; }
        const signature = `${index}|${item.label}|${item.color}|${item.mine}|${item.faceUp}|${item.number}|${surfaceColor}`;
        if (textureSignatureRef.current.get(item.id) !== signature) {
          const texture = makeTexture(item, index + 1, surfaceColor);
          const prior = textureRef.current.get(item.id); if (prior) prior.dispose();
          if (texture) {
            textureRef.current.set(item.id, texture); textureSignatureRef.current.set(item.id, signature);
            (mesh.material as THREE.MeshBasicMaterial[])[4].map = texture; (mesh.material as THREE.MeshBasicMaterial[])[4].needsUpdate = true;
            (mesh.material as THREE.MeshBasicMaterial[])[5].map = texture; (mesh.material as THREE.MeshBasicMaterial[])[5].needsUpdate = true;
          }
        }
      });
      const currentIds = new Set(data.map((item) => item.id));
      for (const [id, mesh] of cardMeshesRef.current) if (!currentIds.has(id)) { scene.remove(mesh); (mesh.material as THREE.MeshBasicMaterial[]).slice(4).forEach((material) => material.dispose()); cardMeshesRef.current.delete(id); textureRef.current.get(id)?.dispose(); textureRef.current.delete(id); textureSignatureRef.current.delete(id); const shadow = shadows.get(id); if (shadow) { scene.remove(shadow); (shadow.material as THREE.Material).dispose(); shadows.delete(id); } }
      renderer.render(scene, camera); frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);
    return () => {
      window.cancelAnimationFrame(frame); observer.disconnect();
      for (const texture of textureRef.current.values()) texture.dispose(); textureRef.current.clear(); textureSignatureRef.current.clear();
      for (const shadow of shadows.values()) (shadow.material as THREE.Material).dispose(); shadows.clear();
      for (const mesh of cardMeshesRef.current.values()) (mesh.material as THREE.MeshBasicMaterial[]).slice(4).forEach((material) => material.dispose());
      cardMeshesRef.current.clear(); cardGeometry.dispose(); shadowGeometry.dispose(); edge.dispose(); renderer.dispose(); canvas.remove();
    };
  }, [onRendererReady, surfaceColor]);

  return <div ref={hostRef} className="three-card-board" aria-hidden="true" />;
}
