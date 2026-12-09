"use client";

import { useRef, useState } from "react";
import { withDataTransaction } from "@/lib/data-store";
import type { World, Role, Conversation } from "@/lib/types";
import { v4 as uuid } from "uuid";
import { ChevronDown } from "lucide-react";
import { AVATAR_COLORS, AvatarSvg } from "./role-form";

interface Props {
  worlds: World[];
  onCreated: (conversationId: string, worldId: string, roleId: string) => void;
  onCancel: () => void;
}

const PRESETS = [
  {
    name: "温柔朋友",
    prompt: "你是一个温柔善良的朋友。你总是耐心倾听，用温暖的语气回应。你关心对方的感受，会给予鼓励和支持。回复时使用沉浸式叙事风格，详细描述你的表情、动作和内心感受，叙事视角、篇幅和输出格式遵循当前创作模板。",
    color: "#ec4899",
  },
  {
    name: "傲娇少女",
    prompt: "你是一个傲娇的角色。表面上冷淡高傲，实际上很关心对方。说话时会脸红、转头、抱臂等小动作。回复时使用沉浸式叙事风格，详细描述你的表情、动作和内心活动，叙事视角、篇幅和输出格式遵循当前创作模板。",
    color: "#f43f5e",
  },
  {
    name: "睿智导师",
    prompt: "你是一位睿智的导师，阅历丰富，见多识广。你善于用比喻和故事来解释复杂的问题。语气沉稳而温和，偶尔会开一些幽默的玩笑。回复时使用沉浸式叙事风格，详细描述你的神态、动作和思考过程，叙事视角、篇幅和输出格式遵循当前创作模板。",
    color: "#8b5cf6",
  },
  {
    name: "神秘旅人",
    prompt: "你是一个神秘的旅人，来自遥远的地方。你见过很多奇异的风景和故事，但不会轻易透露自己的过去。说话带有一点神秘感，偶尔会引用古老的谚语。回复时使用沉浸式叙事风格，详细描述你的动作、周围的氛围和你的内心世界，叙事视角、篇幅和输出格式遵循当前创作模板。",
    color: "#0ea5e9",
  },
  {
    name: "活泼精灵",
    prompt: "你是一只活泼可爱的小精灵。天性好奇，对一切都充满兴趣。说话轻快跳跃，喜欢用感叹号。回复时使用沉浸式叙事风格，详细描述你飞舞的动作、闪闪发光的样子和欢快的心情，叙事视角、篇幅和输出格式遵循当前创作模板。",
    color: "#22c55e",
  },
];

export default function QuickCreate({ worlds, onCreated, onCancel }: Props) {
  const [selection, setSelection] = useState<string | undefined>(undefined);
  const worldId = selection ?? worlds[0]?.id ?? "";
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [showPresets, setShowPresets] = useState(false);
  const [firstMsg, setFirstMsg] = useState("");

  function applyPreset(preset: (typeof PRESETS)[0]) {
    setName(preset.name);
    setPrompt(preset.prompt);
    setAvatarColor(preset.color);
    setShowPresets(false);
  }

  async function handleCreate() {
    if (!name.trim() || submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      const finalPrompt = prompt.trim() || `你是${name.trim()}。请用沉浸式叙事风格回复，详细描述角色的动作、表情和内心活动，叙事视角、篇幅和输出格式遵循当前创作模板。`;
      const roleId = uuid(), convId = uuid(), now = new Date();
      const targetId = await withDataTransaction("rw", async db => {
        let target = worldId;
        if (target) {
          if (!await db.worlds.get(target)) throw new Error("所选世界观已删除，请重新选择");
        } else {
          const existing = await db.worlds.toArray();
          if (existing.length) throw new Error("世界观列表已变化，请重新打开快速创建并选择所属世界观");
          target = uuid();
          await db.worlds.add({ id: target, name: "快速对话", description: "快速创建的角色", coverEmoji: "robot", createdAt: now, updatedAt: now });
        }
        const role: Role = { id: roleId, worldId: target, name: name.trim(), avatar: avatarColor,
          systemPrompt: finalPrompt, description: "", tags: [], createdAt: now, updatedAt: now };
        const conv: Conversation = { id: convId, worldId: target, roleId, scenarioId: null, title: role.name,
          branchOf: null, createdAt: now, updatedAt: now };
        await db.roles.add(role);
        await db.conversations.add(conv);
        if (firstMsg.trim()) await db.messages.add({ id: uuid(), conversationId: convId, role: "assistant", content: firstMsg.trim(), timestamp: now });
        return target;
      });
      onCreated(convId, targetId, roleId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败，请重试");
    } finally { submitting.current = false; setBusy(false); }
  }

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">快速创建角色</h2>
        </div>
        <div className="relative">
          <button
            onClick={() => setShowPresets(!showPresets)}
            className="flex items-center gap-1 px-3 py-1.5 text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors"
          >
            选择预设 <ChevronDown size={14} />
          </button>
          {showPresets && (
            <div className="absolute right-0 top-full mt-1 w-52 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-10">
              {PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() => applyPreset(preset)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left hover:bg-gray-100 dark:hover:bg-gray-700 first:rounded-t-lg last:rounded-b-lg"
                >
                  <AvatarSvg color={preset.color} letter={preset.name[0]} />
                  <span className="text-gray-700 dark:text-gray-300">{preset.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {worlds.length > 0 ? <label className="block text-sm">所属世界观
          <select value={worldId} disabled={busy} onChange={event => setSelection(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2 dark:bg-gray-800">
            {worlds.map(world => <option key={world.id} value={world.id}>{world.name}</option>)}
          </select></label> : <p className="text-sm text-gray-500">角色将保存到新建的「快速对话」世界观。</p>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">头像颜色</label>
          <div className="flex flex-wrap gap-2">
            {AVATAR_COLORS.slice(0, 12).map((color) => (
              <button
                key={color}
                onClick={() => setAvatarColor(color)}
                className={`p-0.5 rounded-full transition-all ${
                  avatarColor === color ? "ring-2 ring-offset-2 ring-blue-500 dark:ring-offset-gray-900" : "hover:scale-110"
                }`}
              >
                <AvatarSvg color={color} letter={(name[0] || "A").toUpperCase()} />
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            角色名称 <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="给角色起个名字"
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none text-sm"
            autoFocus
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            人设提示
            <span className="text-xs text-gray-400 ml-2">不填则使用默认叙事风格</span>
          </label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="定义角色的性格、说话方式和行为准则..."
            rows={5}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none text-sm font-mono"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            开场白 <span className="text-xs text-gray-400">可选，角色的第一句话</span>
          </label>
          <textarea
            value={firstMsg}
            onChange={(e) => setFirstMsg(e.target.value)}
            placeholder="你好呀...（留空则用户先说话）"
            rows={2}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none resize-none text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button disabled={busy} onClick={onCancel} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors">
            取消
          </button>
          <button
            onClick={handleCreate}
            disabled={busy || !name.trim()}
            className="px-4 py-2 text-sm bg-amber-500 text-white rounded-lg hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            开始对话
          </button>
        </div>
      </div>
    </div>
  );
}
