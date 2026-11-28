import { useEffect, useRef, useState } from "react";
import { connectRepo, fetchSkillFiles } from "./lib/github.js";
import { DIALECTS, dialectLabel } from "./lib/dialects.js";
import {
  INTERACTION_MODES,
  MODELS,
  answerTurn,
  detectPythonDeps,
  nestedSkillRoot,
  orderedPaths,
  planTurn,
  reapplyDialect,
  starterMeta,
  starterPreview,
  wantsNewSkill,
} from "./lib/generate.js";
import { codeCompletions } from "./lib/complete.js";
import { highlightKind, highlightLines } from "./lib/highlight.js";
import { accountAskBody, accountAskMessage, executeSql, proposeLocalEdit, reviewConfirmState, simulateRun, skillForPath } from "./lib/runPreview.js";
import { extractSelection, languageCompletion, languageHover, languageProblems } from "./lib/languageService.js";
import { diffHunks, hunkPatch, localBareRemote } from "./lib/gitWorkbench.js";
import { createSqlSession, runSqliteSql, sqlStatements } from "./lib/sqliteRun.js";
import { PROVIDERS, addCustomModel, readCustomModels, writeCustomModels } from "./lib/models.js";
import { acceptedUpload, looksBinary, mergeUpload } from "./lib/upload.js";
import { VECTOR_STORES, applyVectorStore, vectorLabel } from "./lib/vectors.js";
import { projectScaffold } from "./lib/scaffold.js";
import { STARTER_FILES } from "./lib/starter.js";
import "./studio-modes.css";
import { addedLines, buildSkillFiles, canReadText, schemaFor } from "./studio-generate.js";
import { pluginCatalog } from "./extensions/catalog.js";
import { createExtensionHost } from "./extensions/host.js";
import { loadExtensionState } from "./extensions/read.js";
import { installFromOpenVsx } from "./extensions/market.js";
import { collectEditorViews, hostedPluginPage, mergeEditorViews } from "./extensions/views.js";
import { dataWatch, openDataModel } from "./lib/dataDebug.js";
import { callOutline, hoverInfo, lintText, matchDiagnostics, projectTasks, symbolEdits, typeProblems, watchValue } from "./lib/studioIntel.js";
import { startExtensionSandbox } from "./extensions/sandbox.js";
import { Charts } from "./Charts.jsx";
import { DiffView } from "./DiffView.jsx";
import {
  TEMPLATES,
  advanceConfirm,
  buildBatch,
  envConfig,
  failurePreview,
  importedSkill,
  isDatabaseWrite,
  isProdDeploy,
  parseBatch,
  writeEnvironment,
  zipFiles,
} from "./lib/controls.js";
import {
  EXAMPLES,
  SHORTCUTS,
  compareDescriptions,
  contextNote,
  frontmatterIssues,
  parallelLanes,
  previewNotes,
  reparentSkill,
  suggestTemplate,
  unwritten,
} from "./lib/experience.js";

const STEP_MS = 42;
const FILE_GAP_MS = 680;
const LINE_MS = 28;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function forcedFailure(text) {
  return /^\s*fail\b/i.test(text) || /\bforced failure\b/i.test(text);
}

const UI_COPY = {
  zh: {
    language: "语言", explorer: "资源管理器", process: "过程", preview: "预览", chart: "图表",
    search: "搜索文件、符号、命令...", description: "描述", mode: "模式", model: "模型", run: "运行", stop: "停止",
    flow: "执行流程", summary: "执行摘要", logs: "日志", status: "状态", lastRun: "上次运行", duration: "耗时", output: "输出", rate: "成功率", runs: "近 7 日运行",
    upToDate: "已同步", modifying: "修改中", success: "成功", error: "错误", steps: "步骤",
    systems: "运行正常", outline: "大纲", timeline: "时间线", bookmarks: "书签",
    noLogs: "还没有日志", noLogsHint: "运行 Skill 后在这里查看日志。",
    newFile: "新建文件", newFolder: "新建文件夹", rename: "重命名", delete: "删除", terminal: "在命令行中打开", copyPath: "复制路径", copyRelative: "复制相对路径", addSource: "添加数据源", openItem: "打开", copyName: "复制名称", duplicate: "创建副本", collapse: "折叠", collapseAll: "全部折叠", findHere: "在文件夹中查找", copyContents: "复制内容",
    newProject: "新建项目", openLocal: "打开本地项目", github: "从 GitHub 加载", recent: "最近打开",
    focus: "聚焦", showPanes: "显示面板", example: "打开示例", edit: "编辑", read: "阅读", viewFile: "查看文件", sideBySide: "并排对比", inlineDiff: "行内差异", export: "导出", history: "历史", connections: "连接", templates: "模板", import: "导入", upload: "上传文本", models: "模型", shortcuts: "快捷键", compare: "对比",
    overview: "Skill 概览", name: "名称", desc: "描述", version: "版本", entry: "入口", deps: "依赖", triggers: "触发", none: "无",
    expected: "预期输出", successPath: "成功路径", errorPath: "异常场景", files: "文件清单", testRun: "测试运行", emptyPreview: "还没有可预览的 Skill",
    liveResult: "结果预览", liveUpdating: "正在根据左侧代码更新", liveEmpty: "这段代码没有输出",
    confirmEdit: "确认这次编辑", accept: "确认", reject: "放弃", skip: "跳过", confirmNote: "运行会写入这些修改。跳过则保持原文件。", streamingEdit: "正在展示编辑，完成后确认", traceEmpty: "大模型的修改会显示在这里，每一批都需要确认。", thinking: "思考中", running: "正在执行",
  },
  en: {
    language: "Language", explorer: "Project", process: "Process", preview: "Preview", chart: "Chart",
    search: "Search files, symbols, commands...", description: "Description", mode: "Mode", model: "Model", run: "Run", stop: "Stop",
    flow: "Execution flow", summary: "EXECUTION SUMMARY", logs: "LOGS", status: "Status", lastRun: "Last Run", duration: "Duration", output: "Output", rate: "Success Rate", runs: "Runs (7d)",
    upToDate: "Idle", modifying: "Modifying", success: "Success", error: "Error", steps: "steps",
    systems: "All systems go", outline: "OUTLINE", timeline: "TIMELINE", bookmarks: "BOOKMARKS",
    noLogs: "No logs yet.", noLogsHint: "Run the skill to see logs here.",
    newFile: "New File", newFolder: "New Folder", rename: "Rename", delete: "Delete", terminal: "Open in Terminal", copyPath: "Copy Path", copyRelative: "Copy Relative Path", addSource: "Add data source", openItem: "Open", copyName: "Copy Name", duplicate: "Duplicate", collapse: "Collapse", collapseAll: "Collapse All", findHere: "Find in Folder", copyContents: "Copy Contents",
    newProject: "New project", openLocal: "Open local project", github: "Load from GitHub", recent: "Recent",
    focus: "Focus", showPanes: "Show panes", example: "Open example", edit: "Edit", read: "Read", viewFile: "View file", sideBySide: "Side by side", inlineDiff: "Inline diff", export: "Export", history: "History", connections: "Connections", templates: "Templates", import: "Import", upload: "Upload text", models: "Models", shortcuts: "Shortcuts", compare: "Compare",
    overview: "Skill overview", name: "Name", desc: "Description", version: "Version", entry: "Entry", deps: "Dependencies", triggers: "Triggers", none: "None",
    expected: "Expected output", successPath: "Success path", errorPath: "Failure cases", files: "Files", testRun: "Test run", emptyPreview: "No skill to preview yet",
    liveResult: "Result preview", liveUpdating: "Updating from the editor", liveEmpty: "This code produced no output",
    confirmEdit: "Confirm this edit", accept: "Accept", reject: "Reject", skip: "Skip", confirmNote: "Run writes these edits. Skip leaves the files unchanged.", streamingEdit: "Showing the edit. Confirm when it finishes", traceEmpty: "Model edits appear here. Each batch waits for approval.", thinking: "Thinking", running: "Running",
  },
  ja: {
    language: "言語", explorer: "エクスプローラー", process: "プロセス", preview: "プレビュー", chart: "チャート",
    search: "ファイル、記号、コマンドを検索...", description: "説明", mode: "モード", model: "モデル", run: "実行", stop: "停止",
    flow: "実行フロー", summary: "実行概要", logs: "ログ", status: "状態", lastRun: "前回", duration: "時間", output: "出力", rate: "成功率", runs: "7日間の実行",
    upToDate: "最新", modifying: "変更中", success: "成功", error: "エラー", steps: "ステップ",
    systems: "正常", outline: "アウトライン", timeline: "タイムライン", bookmarks: "ブックマーク",
    noLogs: "ログはまだありません", noLogsHint: "実行するとここに表示されます。",
    newFile: "新規ファイル", newFolder: "新規フォルダ", rename: "名前変更", delete: "削除", terminal: "ターミナルで開く", copyPath: "パスをコピー", copyRelative: "相対パスをコピー", addSource: "データソースを追加", openItem: "開く", copyName: "名前をコピー", duplicate: "複製", collapse: "折りたたむ", collapseAll: "すべて折りたたむ", findHere: "フォルダ内を検索", copyContents: "内容をコピー",
    newProject: "新規プロジェクト", openLocal: "ローカルを開く", github: "GitHub から読み込む", recent: "最近",
    focus: "フォーカス", showPanes: "ペインを表示", example: "サンプルを開く", edit: "編集", read: "閲覧", viewFile: "ファイル表示", sideBySide: "左右比較", inlineDiff: "インライン差分", export: "書き出し", history: "履歴", connections: "接続", templates: "テンプレート", import: "読み込み", upload: "テキストをアップロード", models: "モデル", shortcuts: "ショートカット", compare: "比較",
    overview: "Skill 概要", name: "名前", desc: "説明", version: "バージョン", entry: "エントリ", deps: "依存", triggers: "トリガー", none: "なし",
    expected: "期待する出力", successPath: "成功パス", errorPath: "異常", files: "ファイル", testRun: "テスト実行", emptyPreview: "プレビューできる Skill がありません",
    liveResult: "結果プレビュー", liveUpdating: "エディタのコードから更新中", liveEmpty: "このコードに出力はありません",
    confirmEdit: "この編集を確認", accept: "確認", reject: "破棄", skip: "スキップ", confirmNote: "実行すると編集が書き込まれます。スキップすると元のファイルのままです。", streamingEdit: "編集を表示中。完了後に確認できます", traceEmpty: "モデルの編集はここに表示され、まとめて確認します。", thinking: "思考中", running: "実行中",
  },
  "zh-Hant": {
    language: "語言", explorer: "專案", process: "過程", preview: "預覽", chart: "圖表",
    search: "搜尋檔案、符號、命令...", description: "描述", mode: "模式", model: "模型", run: "執行", stop: "停止",
    flow: "執行流程", summary: "執行摘要", logs: "紀錄", status: "狀態", lastRun: "上次執行", duration: "耗時", output: "輸出", rate: "成功率", runs: "近 7 日執行",
    upToDate: "閒置", modifying: "修改中", success: "成功", error: "錯誤", steps: "步驟",
    systems: "運作正常", outline: "大綱", timeline: "時間軸", bookmarks: "書籤",
    noLogs: "還沒有紀錄", noLogsHint: "執行 Skill 後會顯示在這裡。",
    newFile: "新增檔案", newFolder: "新增資料夾", rename: "重新命名", delete: "刪除", terminal: "在終端機中開啟", copyPath: "複製路徑", copyRelative: "複製相對路徑", addSource: "新增資料來源", openItem: "開啟", copyName: "複製名稱", duplicate: "建立複本", collapse: "摺疊", collapseAll: "全部摺疊", findHere: "在資料夾中尋找", copyContents: "複製內容",
    newProject: "新增專案", openLocal: "開啟本機專案", github: "從 GitHub 載入", recent: "最近開啟",
    focus: "聚焦", showPanes: "顯示面板", example: "開啟範例", edit: "編輯", read: "閱讀", viewFile: "檢視檔案", sideBySide: "並排比較", inlineDiff: "行內差異", export: "匯出", history: "歷史", connections: "連線", templates: "範本", import: "匯入", upload: "上傳文字", models: "模型", shortcuts: "快捷鍵", compare: "比較",
    overview: "Skill 概覽", name: "名稱", desc: "描述", version: "版本", entry: "進入點", deps: "相依", triggers: "觸發", none: "無",
    expected: "預期輸出", successPath: "成功路徑", errorPath: "異常情況", files: "檔案清單", testRun: "測試執行", emptyPreview: "還沒有可預覽的 Skill",
    liveResult: "結果預覽", liveUpdating: "正在根據左側程式碼更新", liveEmpty: "這段程式碼沒有輸出",
    confirmEdit: "確認這次編輯", accept: "確認", reject: "放棄", skip: "跳過", confirmNote: "執行會寫入這些修改。跳過則保持原檔案。", streamingEdit: "正在展示編輯，完成後確認", traceEmpty: "模型的修改會顯示在這裡，每一批都需要確認。", thinking: "思考中", running: "正在執行",
  },
  ko: {
    language: "언어", explorer: "프로젝트", process: "프로세스", preview: "미리보기", chart: "차트",
    search: "파일, 기호, 명령 검색...", description: "설명", mode: "모드", model: "모델", run: "실행", stop: "중지",
    flow: "실행 흐름", summary: "실행 요약", logs: "로그", status: "상태", lastRun: "마지막 실행", duration: "소요 시간", output: "출력", rate: "성공률", runs: "최근 7일 실행",
    upToDate: "대기", modifying: "수정 중", success: "성공", error: "오류", steps: "단계",
    systems: "정상", outline: "개요", timeline: "타임라인", bookmarks: "책갈피",
    noLogs: "로그가 없습니다", noLogsHint: "Skill을 실행하면 여기에 표시됩니다.",
    newFile: "새 파일", newFolder: "새 폴더", rename: "이름 바꾸기", delete: "삭제", terminal: "터미널에서 열기", copyPath: "경로 복사", copyRelative: "상대 경로 복사", addSource: "데이터 소스 추가", openItem: "열기", copyName: "이름 복사", duplicate: "복제", collapse: "접기", collapseAll: "모두 접기", findHere: "폴더에서 찾기", copyContents: "내용 복사",
    newProject: "새 프로젝트", openLocal: "로컬 프로젝트 열기", github: "GitHub에서 불러오기", recent: "최근 항목",
    focus: "포커스", showPanes: "패널 표시", example: "예제 열기", edit: "편집", read: "읽기", viewFile: "파일 보기", sideBySide: "나란히 비교", inlineDiff: "인라인 차이", export: "내보내기", history: "기록", connections: "연결", templates: "템플릿", import: "가져오기", upload: "텍스트 업로드", models: "모델", shortcuts: "단축키", compare: "비교",
    overview: "Skill 개요", name: "이름", desc: "설명", version: "버전", entry: "진입점", deps: "의존성", triggers: "트리거", none: "없음",
    expected: "예상 출력", successPath: "성공 경로", errorPath: "오류 사례", files: "파일", testRun: "테스트 실행", emptyPreview: "미리볼 Skill이 없습니다",
    liveResult: "결과 미리보기", liveUpdating: "왼쪽 코드로 업데이트 중", liveEmpty: "이 코드에는 출력이 없습니다",
    confirmEdit: "이 편집 확인", accept: "확인", reject: "취소", skip: "건너뛰기", confirmNote: "실행하면 편집이 저장됩니다. 건너뛰면 파일이 그대로 남습니다.", streamingEdit: "편집을 보여주는 중. 끝나면 확인", traceEmpty: "모델 편집이 여기에 표시되며, 각 묶음은 확인이 필요합니다.", thinking: "생각 중", running: "실행 중",
  },
  es: {
    language: "Idioma", explorer: "Proyecto", process: "Proceso", preview: "Vista previa", chart: "Gráfico",
    search: "Buscar archivos, símbolos, comandos...", description: "Descripción", mode: "Modo", model: "Modelo", run: "Ejecutar", stop: "Detener",
    flow: "FLUJO DE EJECUCIÓN", summary: "RESUMEN", logs: "REGISTROS", status: "Estado", lastRun: "Última ejecución", duration: "Duración", output: "Salida", rate: "Tasa de éxito", runs: "Ejecuciones (7 d)",
    upToDate: "Inactivo", modifying: "Modificando", success: "Correcto", error: "Error", steps: "pasos",
    systems: "Sistemas en orden", outline: "ESQUEMA", timeline: "LÍNEA DE TIEMPO", bookmarks: "MARCADORES",
    noLogs: "Aún no hay registros.", noLogsHint: "Ejecuta el skill para verlos aquí.",
    newFile: "Nuevo archivo", newFolder: "Nueva carpeta", rename: "Renombrar", delete: "Eliminar", terminal: "Abrir en la terminal", copyPath: "Copiar ruta", copyRelative: "Copiar ruta relativa", addSource: "Añadir origen de datos", openItem: "Abrir", copyName: "Copiar nombre", duplicate: "Duplicar", collapse: "Contraer", collapseAll: "Contraer todo", findHere: "Buscar en la carpeta", copyContents: "Copiar contenido",
    newProject: "Nuevo proyecto", openLocal: "Abrir proyecto local", github: "Cargar desde GitHub", recent: "Recientes",
    focus: "Enfocar", showPanes: "Mostrar paneles", example: "Abrir ejemplo", edit: "Editar", read: "Leer", viewFile: "Ver archivo", sideBySide: "Lado a lado", inlineDiff: "Diferencia en línea", export: "Exportar", history: "Historial", connections: "Conexiones", templates: "Plantillas", import: "Importar", upload: "Subir texto", models: "Modelos", shortcuts: "Atajos", compare: "Comparar",
    overview: "Resumen del skill", name: "Nombre", desc: "Descripción", version: "Versión", entry: "Entrada", deps: "Dependencias", triggers: "Disparadores", none: "Ninguno",
    expected: "Salida esperada", successPath: "Ruta de éxito", errorPath: "Casos de error", files: "Archivos", testRun: "Ejecución de prueba", emptyPreview: "No hay un skill para previsualizar",
    liveResult: "Vista previa del resultado", liveUpdating: "Actualizando desde el editor", liveEmpty: "Este código no produjo salida",
    confirmEdit: "Confirmar esta edición", accept: "Aceptar", reject: "Rechazar", skip: "Omitir", confirmNote: "Ejecutar escribe estos cambios. Omitir deja los archivos como están.", streamingEdit: "Mostrando la edición. Confirma al terminar", traceEmpty: "Las ediciones del modelo aparecen aquí. Cada lote espera confirmación.", thinking: "Pensando", running: "Ejecutando",
  },
  fr: {
    language: "Langue", explorer: "Projet", process: "Processus", preview: "Aperçu", chart: "Graphique",
    search: "Rechercher des fichiers, symboles, commandes...", description: "Description", mode: "Mode", model: "Modèle", run: "Exécuter", stop: "Arrêter",
    flow: "FLUX D'EXÉCUTION", summary: "RÉSUMÉ", logs: "JOURNAUX", status: "État", lastRun: "Dernière exécution", duration: "Durée", output: "Sortie", rate: "Taux de réussite", runs: "Exécutions (7 j)",
    upToDate: "Inactif", modifying: "Modification", success: "Réussi", error: "Erreur", steps: "étapes",
    systems: "Systèmes opérationnels", outline: "PLAN", timeline: "CHRONOLOGIE", bookmarks: "SIGNETS",
    noLogs: "Aucun journal.", noLogsHint: "Exécutez le skill pour les voir ici.",
    newFile: "Nouveau fichier", newFolder: "Nouveau dossier", rename: "Renommer", delete: "Supprimer", terminal: "Ouvrir dans le terminal", copyPath: "Copier le chemin", copyRelative: "Copier le chemin relatif", addSource: "Ajouter une source", openItem: "Ouvrir", copyName: "Copier le nom", duplicate: "Dupliquer", collapse: "Réduire", collapseAll: "Tout réduire", findHere: "Rechercher dans le dossier", copyContents: "Copier le contenu",
    newProject: "Nouveau projet", openLocal: "Ouvrir un projet local", github: "Charger depuis GitHub", recent: "Récents",
    focus: "Focus", showPanes: "Afficher les volets", example: "Ouvrir un exemple", edit: "Modifier", read: "Lire", viewFile: "Voir le fichier", sideBySide: "Côte à côte", inlineDiff: "Différence en ligne", export: "Exporter", history: "Historique", connections: "Connexions", templates: "Modèles", import: "Importer", upload: "Téléverser du texte", models: "Modèles", shortcuts: "Raccourcis", compare: "Comparer",
    overview: "Aperçu du skill", name: "Nom", desc: "Description", version: "Version", entry: "Entrée", deps: "Dépendances", triggers: "Déclencheurs", none: "Aucun",
    expected: "Sortie attendue", successPath: "Chemin de succès", errorPath: "Cas d'échec", files: "Fichiers", testRun: "Exécution de test", emptyPreview: "Aucun skill à prévisualiser",
    liveResult: "Aperçu du résultat", liveUpdating: "Mise à jour depuis l'éditeur", liveEmpty: "Ce code n'a rien affiché",
    confirmEdit: "Confirmer cette modification", accept: "Accepter", reject: "Rejeter", skip: "Ignorer", confirmNote: "Exécuter écrit ces modifications. Ignorer laisse les fichiers inchangés.", streamingEdit: "Modification affichée. Confirmez à la fin", traceEmpty: "Les modifications du modèle s'affichent ici. Chaque lot attend une confirmation.", thinking: "Réflexion", running: "Exécution",
  },
  de: {
    language: "Sprache", explorer: "Projekt", process: "Ablauf", preview: "Vorschau", chart: "Diagramm",
    search: "Dateien, Symbole, Befehle suchen...", description: "Beschreibung", mode: "Modus", model: "Modell", run: "Ausführen", stop: "Stopp",
    flow: "ABLAUF", summary: "ZUSAMMENFASSUNG", logs: "PROTOKOLLE", status: "Status", lastRun: "Letzter Lauf", duration: "Dauer", output: "Ausgabe", rate: "Erfolgsquote", runs: "Läufe (7 T)",
    upToDate: "Bereit", modifying: "Wird geändert", success: "Erfolg", error: "Fehler", steps: "Schritte",
    systems: "Systeme bereit", outline: "GLIEDERUNG", timeline: "ZEITACHSE", bookmarks: "LESEZEICHEN",
    noLogs: "Noch keine Protokolle.", noLogsHint: "Skill ausführen, um Protokolle zu sehen.",
    newFile: "Neue Datei", newFolder: "Neuer Ordner", rename: "Umbenennen", delete: "Löschen", terminal: "Im Terminal öffnen", copyPath: "Pfad kopieren", copyRelative: "Relativen Pfad kopieren", addSource: "Datenquelle hinzufügen", openItem: "Öffnen", copyName: "Namen kopieren", duplicate: "Duplizieren", collapse: "Einklappen", collapseAll: "Alle einklappen", findHere: "Im Ordner suchen", copyContents: "Inhalt kopieren",
    newProject: "Neues Projekt", openLocal: "Lokales Projekt öffnen", github: "Von GitHub laden", recent: "Zuletzt",
    focus: "Fokus", showPanes: "Bereiche anzeigen", example: "Beispiel öffnen", edit: "Bearbeiten", read: "Lesen", viewFile: "Datei anzeigen", sideBySide: "Nebeneinander", inlineDiff: "Inline-Diff", export: "Exportieren", history: "Verlauf", connections: "Verbindungen", templates: "Vorlagen", import: "Importieren", upload: "Text hochladen", models: "Modelle", shortcuts: "Kurzbefehle", compare: "Vergleichen",
    overview: "Skill-Übersicht", name: "Name", desc: "Beschreibung", version: "Version", entry: "Einstieg", deps: "Abhängigkeiten", triggers: "Auslöser", none: "Keine",
    expected: "Erwartete Ausgabe", successPath: "Erfolgspfad", errorPath: "Fehlerfälle", files: "Dateien", testRun: "Testlauf", emptyPreview: "Noch kein Skill zur Vorschau",
    liveResult: "Ergebnisvorschau", liveUpdating: "Aktualisiert aus dem Editor", liveEmpty: "Dieser Code hat nichts ausgegeben",
    confirmEdit: "Diese Bearbeitung bestätigen", accept: "Übernehmen", reject: "Verwerfen", skip: "Überspringen", confirmNote: "Ausführen schreibt diese Änderungen. Überspringen lässt die Dateien unverändert.", streamingEdit: "Bearbeitung wird gezeigt. Danach bestätigen", traceEmpty: "Modelländerungen erscheinen hier. Jede Gruppe wartet auf Bestätigung.", thinking: "Denkt nach", running: "Wird ausgeführt",
  },
};

const LANGUAGES = [
  { id: "en", native: "English", html: "en" },
  { id: "zh", native: "简体中文", html: "zh-CN" },
  { id: "zh-Hant", native: "繁體中文", html: "zh-TW" },
  { id: "ja", native: "日本語", html: "ja" },
  { id: "ko", native: "한국어", html: "ko" },
  { id: "es", native: "Español", html: "es" },
  { id: "fr", native: "Français", html: "fr" },
  { id: "de", native: "Deutsch", html: "de" },
];

const LANG_UI = {
  en: { settings: "Settings", theme: "Theme", themeDark: "Dark", themeWhite: "White", uiFont: "Interface font", codeFont: "Code font", zoom: "Zoom", close: "Close", skillDetails: "Skill Details", problems: "Problems", debug: "Debug", filesRail: "Files", searchRail: "Search", source: "Source Control", extensions: "Extensions", describe: "Describe the skill to run or the change to make...", langChanged: "Language set to English", terminalTab: "Terminal", completed: "Completed", failed: "Failed", pending: "Pending", running: "Running", waiting: "Waiting for approval", noRuns: "No runs yet", idle: "Idle", pyManager: "Python Environments", databases: "Database Connections", tokenBill: "Token usage is billed by your provider directly.", user: "User", addUser: "Add", removeUser: "Remove", userName: "User name", userSwitched: "Switched to", userExists: "That user already exists.", keyScope: "This key is saved on this device." },
  zh: { settings: "设置", theme: "主题", themeDark: "深色", themeWhite: "白色", uiFont: "界面字体", codeFont: "代码字体", zoom: "缩放", close: "关闭", skillDetails: "Skill 详情", problems: "问题", debug: "调试", filesRail: "文件", searchRail: "搜索", source: "源代码管理", extensions: "扩展", describe: "描述要运行的 Skill，或要做的修改...", langChanged: "语言已切换为简体中文", terminalTab: "终端", completed: "已完成", failed: "失败", pending: "等待中", running: "运行中", waiting: "等待确认", noRuns: "尚无运行", idle: "空闲", pyManager: "Python 环境", databases: "数据库连接", tokenBill: "Token 用量由你的模型服务商直接计费。", user: "用户", addUser: "添加", removeUser: "移除", userName: "用户名", userSwitched: "已切换到", userExists: "这个用户已存在。", keyScope: "这把密钥只保存在这台设备上。" },
  "zh-Hant": { settings: "設定", theme: "主題", themeDark: "深色", themeWhite: "白色", uiFont: "介面字型", codeFont: "程式字型", zoom: "縮放", close: "關閉", skillDetails: "Skill 詳細資料", problems: "問題", debug: "偵錯", filesRail: "檔案", searchRail: "搜尋", source: "原始碼管理", extensions: "擴充功能", describe: "描述要執行的 Skill，或要做的修改...", langChanged: "語言已切換為繁體中文", terminalTab: "終端機", completed: "已完成", failed: "失敗", pending: "等待中", running: "執行中", waiting: "等待確認", noRuns: "尚無執行", idle: "閒置", pyManager: "Python 環境", databases: "資料庫連線", tokenBill: "Token 用量由你的模型服務商直接計費。", user: "使用者", addUser: "新增", removeUser: "移除", userName: "使用者名稱", userSwitched: "已切換到", userExists: "這個使用者已存在。", keyScope: "這把金鑰只保存在這台裝置上。" },
  ja: { settings: "設定", theme: "テーマ", themeDark: "ダーク", themeWhite: "ホワイト", uiFont: "画面のフォント", codeFont: "コードのフォント", zoom: "ズーム", close: "閉じる", skillDetails: "Skill の詳細", problems: "問題", debug: "デバッグ", filesRail: "ファイル", searchRail: "検索", source: "ソース管理", extensions: "拡張機能", describe: "実行する Skill、または変更内容を入力...", langChanged: "言語を日本語に切り替えました", terminalTab: "ターミナル", completed: "完了", failed: "失敗", pending: "保留", running: "実行中", waiting: "確認待ち", noRuns: "実行はまだありません", idle: "待機", pyManager: "Python 環境", databases: "データベース接続", tokenBill: "トークン使用量はプロバイダから直接請求されます。", user: "ユーザー", addUser: "追加", removeUser: "削除", userName: "ユーザー名", userSwitched: "切り替えました", userExists: "そのユーザーは既にいます。", keyScope: "このキーはこのデバイスに保存されます。" },
  ko: { settings: "설정", theme: "테마", themeDark: "다크", themeWhite: "화이트", uiFont: "인터페이스 글꼴", codeFont: "코드 글꼴", zoom: "확대/축소", close: "닫기", skillDetails: "Skill 세부 정보", problems: "문제", debug: "디버그", filesRail: "파일", searchRail: "검색", source: "소스 제어", extensions: "확장", describe: "실행할 Skill 또는 변경할 내용을 입력...", langChanged: "언어가 한국어로 변경되었습니다", terminalTab: "터미널", completed: "완료", failed: "실패", pending: "대기 중", running: "실행 중", waiting: "승인 대기", noRuns: "실행 기록 없음", idle: "대기", pyManager: "Python 환경", databases: "데이터베이스 연결", tokenBill: "토큰 사용량은 제공업체에서 직접 청구됩니다.", user: "사용자", addUser: "추가", removeUser: "제거", userName: "사용자 이름", userSwitched: "전환됨", userExists: "이미 있는 사용자입니다.", keyScope: "이 키는 이 기기에 저장됩니다." },
  es: { settings: "Ajustes", theme: "Tema", themeDark: "Oscuro", themeWhite: "Blanco", uiFont: "Fuente de la interfaz", codeFont: "Fuente del código", zoom: "Zoom", close: "Cerrar", skillDetails: "Detalles del skill", problems: "Problemas", debug: "Depuración", filesRail: "Archivos", searchRail: "Buscar", source: "Control de código", extensions: "Extensiones", describe: "Describe el skill que quieres ejecutar o el cambio...", langChanged: "Idioma cambiado a español", terminalTab: "Terminal", completed: "Completado", failed: "Error", pending: "Pendiente", running: "En ejecución", waiting: "Esperando confirmación", noRuns: "Sin ejecuciones", idle: "Inactivo", pyManager: "Entornos de Python", databases: "Conexiones de base de datos", tokenBill: "El uso de tokens lo factura directamente tu proveedor.", user: "Usuario", addUser: "Añadir", removeUser: "Quitar", userName: "Nombre de usuario", userSwitched: "Cambiado a", userExists: "Ese usuario ya existe.", keyScope: "Esta clave se guarda en este dispositivo." },
  fr: { settings: "Réglages", theme: "Thème", themeDark: "Sombre", themeWhite: "Blanc", uiFont: "Police de l'interface", codeFont: "Police du code", zoom: "Zoom", close: "Fermer", skillDetails: "Détails du skill", problems: "Problèmes", debug: "Débogage", filesRail: "Fichiers", searchRail: "Rechercher", source: "Contrôle de code", extensions: "Extensions", describe: "Décrivez le skill à exécuter ou la modification...", langChanged: "Langue définie sur le français", terminalTab: "Terminal", completed: "Terminé", failed: "Échec", pending: "En attente", running: "En cours", waiting: "En attente de confirmation", noRuns: "Aucune exécution", idle: "Inactif", pyManager: "Environnements Python", databases: "Connexions de base de données", tokenBill: "L'utilisation des jetons est facturée directement par votre fournisseur.", user: "Utilisateur", addUser: "Ajouter", removeUser: "Retirer", userName: "Nom d'utilisateur", userSwitched: "Basculé vers", userExists: "Cet utilisateur existe déjà.", keyScope: "Cette clé est enregistrée sur cet appareil." },
  de: { settings: "Einstellungen", theme: "Design", themeDark: "Dunkel", themeWhite: "Weiß", uiFont: "Oberflächenschrift", codeFont: "Codeschrift", zoom: "Zoom", close: "Schließen", skillDetails: "Skill-Details", problems: "Probleme", debug: "Debug", filesRail: "Dateien", searchRail: "Suchen", source: "Quellcodeverwaltung", extensions: "Erweiterungen", describe: "Skill oder gewünschte Änderung beschreiben...", langChanged: "Sprache auf Deutsch gesetzt", terminalTab: "Terminal", completed: "Abgeschlossen", failed: "Fehlgeschlagen", pending: "Ausstehend", running: "Läuft", waiting: "Wartet auf Bestätigung", noRuns: "Noch keine Läufe", idle: "Bereit", pyManager: "Python-Umgebungen", databases: "Datenbankverbindungen", tokenBill: "Die Token-Nutzung wird direkt von Ihrem Anbieter berechnet.", user: "Benutzer", addUser: "Hinzufügen", removeUser: "Entfernen", userName: "Benutzername", userSwitched: "Gewechselt zu", userExists: "Dieser Benutzer existiert bereits.", keyScope: "Dieser Schlüssel wird auf diesem Gerät gespeichert." },
};

const PYTHON_ENVS = [
  { id: "myenv", name: "base", kind: "conda", version: "3.11.5", where: "conda/envs/base" },
  { id: "venv", name: ".venv", kind: "venv", version: "3.11.5", where: ".venv" },
  { id: "system", name: "python", kind: "system", version: "3.12.7", where: "/usr/bin" },
];
const CONDA_VERSIONS = ["3.10.14", "3.11.5", "3.12.7", "3.13.1"];
const CONDA_PACKAGES = ["pyyaml", "pytest", "requests"];
const PY_KEY = "skill-studio-pythons";

function readPythons() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PY_KEY) || "null");
    if (!raw || !Array.isArray(raw.envs)) return null;
    const custom = raw.envs.filter((item) => item && item.id && item.name && item.version && item.kind === "conda" && !PYTHON_ENVS.some((base) => base.id === item.id));
    return { envs: [...PYTHON_ENVS, ...custom], current: typeof raw.current === "string" ? raw.current : "myenv" };
  } catch {
    return null;
  }
}

function editedSource(source, path, text) {
  const phrase = (String(text).match(/["']([^"']+)["']/)?.[1] || String(text)).replace(/\s+/g, " ").trim().slice(0, 80);
  const safe = phrase.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  if (path.endsWith(".py") && source.includes('"de": "Hallo, {name}!",')) {
    const line = `        "extra": "${safe}",`;
    return { next: source.replace('"de": "Hallo, {name}!",', `"de": "Hallo, {name}!",\n${line}`), diffText: line.trim() };
  }
  const line = path.endsWith(".py") ? `# ${safe}` : safe;
  const base = source.endsWith("\n") || source === "" ? source : `${source}\n`;
  return { next: `${base}${line}\n`, diffText: line };
}

function logBadge(item) {
  if (item.badge) return item.badge;
  const tool = item.tool || "";
  if (tool === "read") return "READ";
  if (tool === "write") return "WRITE";
  if (tool === "diff") return "DIFF";
  if (tool === "status" || item.kind === "status") return "STATUS";
  return "INFO";
}

function uid() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function clock() {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
}

function logTone(item) {
  if (item.tone) return item.tone;
  const tool = item.tool || "";
  const text = item.text || "";
  if (tool === "fail" || /error|failed/i.test(text)) return "error";
  if (tool === "pass" || /\bdone\b|passed|finished/i.test(text)) return "success";
  if (tool === "read" || tool === "write" || tool === "command" || tool === "install") return "tool";
  if (/warn/i.test(text)) return "warning";
  return "info";
}

function defaultModes() {
  return { auto: "agent", composer: "agent", gpt: "agent", claude: "agent", grok: "agent" };
}

function studioModeFor(stored, allowAgent) {
  if (stored === "ask" || stored === "plan" || stored === "edit") return stored;
  return allowAgent ? "agent" : "ask";
}

const STUDIO_MODES = [
  { id: "agent", label: "Agent", blurb: "Read and write files, run commands, and use tools" },
  { id: "ask", label: "Ask", blurb: "Answer only. Does not change files or run commands" },
  { id: "plan", label: "Plan", blurb: "Show a plan, then run it after you confirm" },
  { id: "edit", label: "Edit", blurb: "Change files only. Does not run commands" },
];

const STUDIO_CATALOG = [
  ["xAI", [["grok-4.7", "Grok 4.7"], ["grok-4.6", "Grok 4.6"], ["grok-5", "Grok 5 Preview"]]],
  ["OpenAI", [["gpt-6.2-astra", "GPT-6.2 Astra"], ["gpt-6.2-sol", "GPT-6.2 Sol"]]],
  ["Anthropic", [["claude-fable-5.2", "Claude Fable 5.2"], ["claude-opus-5.5", "Claude Opus 5.5"]]],
  ["Google", [["gemini-4-neon", "Gemini 4 Neon"], ["gemini-4-carbon", "Gemini 4 Carbon"]]],
  ["DeepSeek", [["deepseek-v4.1", "DeepSeek V4.1 Flash"]]],
  ["Alibaba", [["qwen4-max", "Qwen4-Max"]]],
].flatMap(([provider, items]) => items.map(([id, label]) => ({
  id,
  label,
  provider,
  style: provider === "xAI" ? "grok" : provider === "Anthropic" ? "claude" : provider === "OpenAI" ? "gpt" : "auto",
  modes: ["agent", "ask", "plan", "edit"],
})));

const EFFORT_ALL = ["Low", "Medium", "High", "Extra High", "Max"];
const MODEL_CAPS = {
  "grok-4.7": { context: ["500,000"], effort: ["Low", "Medium", "High", "Extra High"], fast: true, defaultEffort: "High" },
  "grok-4.6": { context: ["500,000"], effort: ["Low", "High"], fast: true },
  "grok-5": { context: [], effort: [], fast: false },
  "gpt-6.2-astra": { context: ["1,050,000"], effort: ["Low", "Medium", "High", "Extra High"], fast: true },
  "gpt-6.2-sol": { context: ["1,050,000"], effort: ["Low", "Medium", "High", "Extra High"], fast: false },
  "claude-fable-5.2": { context: ["1,000,000"], effort: EFFORT_ALL, fast: true, defaultEffort: "High" },
  "claude-opus-5.5": { context: ["1,000,000"], effort: ["Low", "Medium", "High", "Max"], fast: false },
  "gemini-4-neon": { context: ["1,048,576"], effort: ["Low", "High"], fast: true },
  "gemini-4-carbon": { context: ["1,048,576"], effort: ["Low", "Medium", "High"], fast: false },
  "deepseek-v4.1": { context: ["1,048,576"], effort: [], fast: false },
  "qwen4-max": { context: ["1,000,000"], effort: ["Low", "High", "Extra High"], fast: false, defaultEffort: "High" },
};
const MODEL_OPTS_KEY = "skill-studio-model-options";
const MODEL_CONN_KEY = "skill-studio-model-connections";
const MODEL_KEY_STORE = "skill-studio-model-keys";
const USER_LIST_KEY = "skill-studio-users";
const USER_ID_KEY = "skill-studio-user";
const COMMAND_POLICY_KEY = "skill-studio-command-policy";
const COMMAND_ALLOW_KEY = "skill-studio-command-allowlist";
const PROVIDER_ENDPOINTS = {
  xAI: "https://api.x.ai/v1/chat/completions",
  OpenAI: "https://api.openai.com/v1/chat/completions",
  Anthropic: "https://api.anthropic.com/v1/chat/completions",
  Google: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  DeepSeek: "https://api.deepseek.com/chat/completions",
  Alibaba: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
  Mistral: "https://api.mistral.ai/v1/chat/completions",
  Moonshot: "https://api.moonshot.cn/v1/chat/completions",
};
const VENDOR_MODEL_IDS = {
  "grok-4.7": "grok-4.7",
  "grok-4.6": "grok-4.6",
  "grok-5": "",
  "gpt-6.2-astra": "gpt-6.2-astra",
  "gpt-6.2-sol": "gpt-6.2-sol",
  "claude-fable-5.2": "claude-fable-5-2",
  "claude-opus-5.5": "claude-opus-5-5",
  "gemini-4-neon": "gemini-4-neon",
  "gemini-4-carbon": "gemini-4-carbon",
  "deepseek-v4.1": "deepseek-flash",
  "qwen4-max": "qwen4-max",
};

function vendorModelId(id) {
  const text = String(id || "").trim();
  if (Object.prototype.hasOwnProperty.call(VENDOR_MODEL_IDS, text)) return VENDOR_MODEL_IDS[text];
  return text;
}

function providerEndpoint(provider) {
  return PROVIDER_ENDPOINTS[provider] || "";
}

function parseModelFiles(text, root) {
  let source = String(text || "").replace(/\r\n/g, "\n").trim();
  const fence = source.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fence) source = fence[1].trim();
  const files = {};
  const pattern = /<<<FILE\s+([^>\n]+)>>>([\s\S]*?)(?=<<<FILE\s+[^>\n]+>>>|<<<END>>>|$)/g;
  let match;
  while ((match = pattern.exec(source))) {
    let rel = match[1].trim().replace(/\\/g, "/").replace(/^\.?\//, "");
    if (rel === root || rel.startsWith(`${root}/`)) rel = rel.slice(root.length).replace(/^\//, "");
    if (!rel || rel.split("/").some((part) => !part || part === "." || part === "..")) continue;
    let body = match[2].replace(/^\n/, "").replace(/\s+$/, "");
    if (body) body += "\n";
    files[`${root}/${rel}`] = body;
  }
  return files;
}

function modelFilePrompt(text, root, files) {
  const current = files[`${root}/scripts/main.py`];
  return [
    "You are editing a skill project. Return only the files that should change, in this exact format:",
    "<<<FILE relative/path>>>",
    "file contents",
    "<<<END>>>",
    "Always include SKILL.md and scripts/main.py.",
    "scripts/main.py must include if __name__ == \"__main__\" and, when run with python3, print exactly the text the request asks for.",
    `Skill root: ${root}`,
    current ? `Current scripts/main.py:\n${String(current).slice(0, 1500)}` : "",
    `Request:\n${text}`,
  ].filter(Boolean).join("\n\n");
}

function readJsonObject(storage, key) {
  try {
    const raw = JSON.parse(storage?.getItem(key) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function readModelConns() {
  return Object.fromEntries(Object.entries(readJsonObject(globalThis.localStorage, MODEL_CONN_KEY))
    .filter(([, value]) => value && typeof value.endpoint === "string")
    .map(([id, value]) => [id, { endpoint: value.endpoint }]));
}

function publicAccount(item) {
  if (!item?.id || !item?.name) return null;
  const account = { id: String(item.id).slice(0, 80), name: String(item.name).slice(0, 40) };
  if (item.provider === "google" || item.provider === "github" || item.provider === "wealthguide") account.provider = item.provider;
  const login = String(item.login || "").trim();
  const email = String(item.email || "").trim();
  const avatar = String(item.avatar || "").trim();
  if (login) account.login = login.slice(0, 80);
  if (email) account.email = email.slice(0, 120);
  if (/^https:\/\/\S+$/.test(avatar)) account.avatar = avatar.slice(0, 2000);
  return account;
}

function readUsers() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(USER_LIST_KEY) || "[]");
    const users = Array.isArray(raw) ? raw.map(publicAccount).filter(Boolean).slice(0, 20) : [];
    if (users.length) return users;
  } catch { /* start with one local user */ }
  const fallback = [{ id: "user-1", name: "User 1" }];
  try { globalThis.localStorage?.setItem(USER_LIST_KEY, JSON.stringify(fallback)); } catch { /* keep in memory */ }
  return fallback;
}

function readActiveUserId(users) {
  const id = globalThis.localStorage?.getItem(USER_ID_KEY) || "";
  return users.some((item) => item.id === id) ? id : users[0].id;
}

function readKeyVault() {
  const raw = readJsonObject(globalThis.localStorage, MODEL_KEY_STORE);
  const users = raw.users;
  return users && typeof users === "object" && !Array.isArray(users) ? users : {};
}

function keysForUser(userId) {
  const own = readKeyVault()[userId];
  if (!own || typeof own !== "object" || Array.isArray(own)) return {};
  return Object.fromEntries(Object.entries(own).filter(([, value]) => typeof value === "string"));
}

function readCommandPolicy() {
  const value = globalThis.localStorage?.getItem(COMMAND_POLICY_KEY);
  return value === "allowlist" || value === "everything" ? value : "ask";
}

function readAllowlist() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(COMMAND_ALLOW_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function commandNames(script) {
  const names = [];
  String(script || "").split(/[\n;|&]+/).forEach((part) => {
    const word = part.trim().replace(/^[`$(]+/, "").split(/\s+/)[0] || "";
    const name = word.split("/").pop();
    if (!name || !/^[A-Za-z][\w.-]*$/.test(name)) return;
    if (["if", "then", "fi", "do", "done", "else", "elif", "for", "while", "case", "in", "echo", "cd"].includes(name)) return;
    if (!names.includes(name)) names.push(name);
  });
  return names;
}

function pendingScript(text, fallback) {
  const lines = String(text || "").split("\n").filter((line) => /^\s*(node|npm|npx|sleep|python3?|bash|sh|git|curl|ls|pwd|pip3?)\b/.test(line));
  return lines.length ? lines.join("\n") : fallback;
}

function readModelKeys(userId) {
  const keys = keysForUser(userId);
  if (Object.keys(keys).length) return keys;
  const legacy = Object.fromEntries(Object.entries(readJsonObject(globalThis.sessionStorage, MODEL_KEY_STORE)).filter(([, value]) => typeof value === "string"));
  if (!Object.keys(legacy).length) return keys;
  const vault = readKeyVault();
  vault[userId] = legacy;
  try {
    globalThis.localStorage?.setItem(MODEL_KEY_STORE, JSON.stringify({ users: vault }));
    globalThis.sessionStorage?.removeItem(MODEL_KEY_STORE);
  } catch { /* keep in memory */ }
  return legacy;
}

function modelCaps(id) {
  return MODEL_CAPS[id] || { context: [], effort: [], fast: false };
}

function modelChoice(id, saved) {
  const caps = modelCaps(id);
  const pick = saved?.[id] || {};
  return {
    context: caps.context.includes(pick.context) ? pick.context : (caps.context[0] || ""),
    effort: caps.effort.includes(pick.effort) ? pick.effort : (caps.effort.includes(caps.defaultEffort) ? caps.defaultEffort : (caps.effort.includes("Medium") ? "Medium" : caps.effort[0] || "")),
    fast: caps.fast ? Boolean(pick.fast) : false,
  };
}

function modelMenuTitle(item, saved) {
  const pick = modelChoice(item.id, saved);
  return [item.label, pick.effort, pick.fast ? "Fast" : ""].filter(Boolean).join(" ");
}

function placeModelMenu(button) {
  const rect = button.getBoundingClientRect();
  const host = button.closest("section.agent")?.getBoundingClientRect();
  const inset = 12;
  const bounds = host || { left: inset, right: window.innerWidth - inset, width: window.innerWidth - inset * 2 };
  const width = Math.max(120, Math.round(bounds.width - inset * 2));
  return {
    bottom: Math.round(window.innerHeight - rect.top + 8),
    right: Math.max(8, Math.round(window.innerWidth - (bounds.right - inset))),
    width,
    maxHeight: Math.max(180, Math.round(rect.top - 16)),
  };
}

function readModelOpts() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(MODEL_OPTS_KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

const EXTRA_MODEL_KEY = "skill-studio-extra-models";

function readExtraModels() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(EXTRA_MODEL_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((item) => item && item.id && item.label) : [];
  } catch {
    return [];
  }
}

function modeLabel(id) {
  return STUDIO_MODES.find((item) => item.id === id)?.label || INTERACTION_MODES.find((item) => item.id === id)?.label || "Agent";
}

function emptyPreview(name) {
  return {
    typeLabel: "Custom",
    modelLabel: "Auto",
    flow: [`${name} has no skill yet. Describe one, or open one from a repository.`],
    expected: [],
    tests: [],
    databaseOp: null,
    python: detectPythonDeps({}),
    fileList: [],
    planFiles: [],
    planPending: false,
  };
}

const PANE_KEY = "skill-studio-panes";

function clampPane(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function readPanes() {
  try {
    const raw = JSON.parse(localStorage.getItem(PANE_KEY) || "{}");
    return { explorer: clampPane(raw.explorer, 180, 460, 252), agent: clampPane(raw.agent, 220, 560, 380) };
  } catch {
    return { explorer: 252, agent: 380 };
  }
}

const GREETING_PY = `"""Greeting skill. Say hello with a personalized message."""
import os
import json
from typing import Dict, Any


def run(input_data: Dict[str, Any]) -> Dict[str, Any]:
    """Main entrypoint for the greeting skill."""
    name = input_data.get("name", "World")
    greeting = f"Hello, {name}!"
    message = f"{greeting} Have a great day."
    output = {
        "success": True,
        "message": message,
        "name": name,
        "timestamp": os.getenv("CURRENT_TIME", "unknown"),
    }
    return output


if __name__ == "__main__":
    test_input = {"name": "Alice"}
    result = run(test_input)
    print(result)
`;

const SAMPLE_MAIN = "my-skill/scripts/main.py";
const SAMPLE_SKILL = "my-skill/SKILL.md";
const SAMPLE_README = "my-skill/references/overview.md";
const SAMPLE_FOLDERS = [
  "my-skill",
  "my-skill/scripts",
  "my-skill/references",
  "my-skill/assets",
  "my-skill/tests",
  "my-skill/sub-skill-a",
  "my-skill/sub-skill-a/scripts",
];
const SAMPLE_OPEN = {
  "": true,
  "my-skill": true,
  "my-skill/scripts": true,
  "my-skill/references": true,
  "my-skill/assets": true,
  "my-skill/tests": true,
  "my-skill/sub-skill-a": true,
  "my-skill/sub-skill-a/scripts": true,
};

const SKILL_MD = `# my-skill

Run the scripts in this skill, then write a short summary.

## Steps
- Read the request
- Run scripts/main.py
- Check references/overview.md

## Inputs
- name: string, optional

## Outputs
- message: string

## Layout
- skill.yaml describes the skill
- scripts/main.py is the entrypoint
- references/overview.md explains the behavior
- assets/example.json is a sample request
- assets/page.html, assets/badge.svg, and assets/notes.csv open in the editor
- tests/test_main.py checks the entrypoint
`;
const SKILL_YAML = `# Skill: Customer Onboarding
metadata:
  name: onboard_customer
  version: 1.2.0
  description: Onboard a new customer with welcome email, account setup, and initial data sync.
  author: Skill Studio
  created_at: 2024-05-18T10:00:00Z
  updated_at: 2024-05-20T14:30:00Z
execution:
  engine: skill-studio
  entrypoint: main.py
  timeout: 300
steps:
  - id: validate_input
    type: python
    function: validate
    description: Validate customer input data
  - id: create_account
    type: python
    function: create_account
    description: Create account and profile
  - id: send_welcome_email
    type: python
    function: send_email
    description: Send welcome email
  - id: sync_data
    type: integration
    integration: data-sync
    description: Sync customer data to CRM
onboarding_flow:
  start: validate_input
  path:
    - validate_input
    - create_account
    - send_welcome_email
    - sync_data
  end: success
`;

const SAMPLE_FILES = {
  [SAMPLE_SKILL]: SKILL_MD,
  "my-skill/skill.yaml": "name: my-skill\nversion: 0.1.0\ndescription: Run the scripts in this skill, then write a short summary.\nentrypoint: scripts/main.py\npython: \"3.11\"\ninputs:\n  - name: name\n    type: string\n    required: false\noutputs:\n  - name: message\n    type: string\nsteps:\n  - id: read_request\n    description: Read the request\n  - id: run_main\n    script: scripts/main.py\n  - id: check_overview\n    reference: references/overview.md\n",
  "my-skill/requirements.txt": "pyyaml>=6.0\n",
  "my-skill/scripts/__init__.py": "",
  [SAMPLE_MAIN]: "def run(data):\n    name = str(data.get(\"name\", \"there\")).strip() or \"there\"\n    return {\"message\": f\"Hello {name}\"}\n\n\nif __name__ == \"__main__\":\n    print(run({\"name\": \"World\"}))\n",
  "my-skill/scripts/utils.py": "def clean(value):\n    return str(value or \"\").strip()\n",
  [SAMPLE_README]: "# Overview\n\nmy-skill reads a request, runs scripts/main.py, and returns a short message.\n\nOpen SKILL.md for the steps. Sample input lives in assets/example.json.\n",
  "my-skill/assets/example.json": "{\n  \"name\": \"Ada\"\n}\n",
  "my-skill/assets/badge.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"240\" height=\"120\" viewBox=\"0 0 240 120\"><rect width=\"240\" height=\"120\" rx=\"16\" fill=\"#161b22\"/><circle cx=\"58\" cy=\"60\" r=\"28\" fill=\"#f0f6fc\"/><text x=\"100\" y=\"68\" fill=\"#f0f6fc\" font-family=\"sans-serif\" font-size=\"22\">Skill</text></svg>\n",
  "my-skill/assets/page.html": "<!doctype html><html><head><meta charset=\"utf-8\"><title>my-skill</title><style>body{margin:0;font-family:sans-serif;background:#f6f8fa;color:#1f2328}main{max-width:520px;margin:32px auto;padding:24px;background:#fff;border:1px solid #d0d7de;border-radius:12px}h1{margin:0 0 8px;font-size:22px}p{margin:0;line-height:1.5}</style></head><body><main><h1>my-skill</h1><p>This page is rendered in the editor. Use Source in the status bar to see the markup.</p></main></body></html>\n",
  "my-skill/assets/notes.csv": "name,role,note\nAda,owner,Opens the skill\nLin,editor,Checks the page\n",
  "my-skill/tests/test_main.py": "from scripts.main import run\n\n\ndef test_run():\n    assert run({\"name\": \"Ada\"})[\"message\"] == \"Hello Ada\"\n",
  "my-skill/sub-skill-a/SKILL.md": "# sub-skill-a\n\nA nested skill used by my-skill.\n\n## Steps\n- Read the parent request\n- Run scripts/run.py\n",
  "my-skill/sub-skill-a/scripts/run.py": "def run(data):\n    return {\"ok\": True, \"source\": \"sub-skill-a\", \"name\": str(data.get(\"name\", \"\")).strip()}\n",
};

function skillRoots(fileMap) {
  const names = new Set();
  Object.keys(fileMap || {}).forEach((path) => {
    if (path.endsWith("/SKILL.md")) names.add(path.split("/")[0]);
  });
  return [...names];
}

function skillSlug(name) {
  return String(name || "skill").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "skill";
}

function projectDestination(location, folderName) {
  const parent = String(location || "").trim().replace(/\/+$/, "");
  const folder = skillSlug(folderName);
  if (!parent) return "";
  if (parent === folder || parent.endsWith(`/${folder}`)) return parent;
  return `${parent}/${folder}`;
}

function skillProjectFiles(title, template = "skill", rootName = "") {
  const root = skillSlug(rootName || title);
  const label = String(title || root).trim() || root;
  if (template === "blank") {
    return {
      files: { [`${root}/SKILL.md`]: `# ${label}\n\nDescribe this skill.\n` },
      folders: [root],
      root,
      entry: `${root}/SKILL.md`,
    };
  }
  const source = "my-skill";
  const files = Object.fromEntries(Object.entries(SAMPLE_FILES).map(([path, text]) => [
    path === source || path.startsWith(`${source}/`) ? `${root}${path.slice(source.length)}` : path,
    text,
  ]));
  const folders = SAMPLE_FOLDERS.map((path) => (path === source || path.startsWith(`${source}/`) ? `${root}${path.slice(source.length)}` : path));
  return { files, folders, root, entry: `${root}/SKILL.md` };
}

const SAMPLE_TABS = [SAMPLE_SKILL, SAMPLE_MAIN, SAMPLE_README];
const WORKSPACE_KEY = "skill-studio-workspace";
// Price Definition. The LICENSE prohibits changing these amounts, periods, or the 10-month yearly rule.
const STUDIO_PLANS = [
  { id: "free", name: "Free", monthly: 0, yearly: 0, projects: 1, runsPerMonth: 30, debug: false, agent: false, audit: false, en: ["Basic editing", "1 project", "Limited Skill runs", "Community support"], zh: ["基础编辑", "1 个项目", "有限 Skill 运行", "社区支持"] },
  { id: "basic", name: "Basic", monthly: 6, yearly: 60, projects: 3, runsPerMonth: 300, debug: true, agent: true, audit: false, en: ["Full editing, debugging, and Agent mode", "3 projects", "Higher quota", "Priority email"], zh: ["完整编辑+调试+Agent", "3 个项目", "更高额度", "优先邮件"] },
  { id: "pro", name: "Pro", monthly: 15, yearly: 150, projects: null, runsPerMonth: 3000, debug: true, agent: true, audit: false, recommended: true, en: ["Advanced IDE and Agent mode", "Unlimited projects", "High quota", "Priority chat and email"], zh: ["高级 IDE + Agent 模式", "不限项目", "高额度", "优先聊天+邮件"] },
  { id: "max", name: "Max", monthly: 29, yearly: 290, projects: null, runsPerMonth: 10000, debug: true, agent: true, audit: true, en: ["Everything in Pro", "Higher quota and concurrency", "Dedicated support", "Audit logs"], zh: ["全部 Pro 功能", "更高配额与并发", "专属支持", "审计日志"] },
];
const HOST = "http://127.0.0.1:8787";
const appliedAuth = new Set();
// Login Definition. The LICENSE prohibits pointing sign-in at another account service.
const PUBLIC_STUDIO = "https://www.invest-pro.ai";
function pluginSession() {
  return typeof window !== "undefined" && (window.__SKILL_STUDIO_PLUGIN__ === true || window.location.port === "5197");
}
function localPreviewHost() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return window.location.port === "5197" && (host === "127.0.0.1" || host === "localhost");
}
function studioAuthOrigin() {
  return pluginSession() ? "" : "http://localhost:8088";
}
function authUrl(pathname) {
  return new URL(pathname, pluginSession() ? window.location.origin : studioAuthOrigin());
}
// Login Definition. The LICENSE requires this SSO client id.
const SSO_CLIENT = "skill-studio";
const SSO_STATE_KEY = "wealthguide:sso:skill-studio:state";
const SSO_ATTEMPT_KEY = "wealthguide:sso:skill-studio:silent-attempt";
const SSO_COOKIE_PUBLISHED_KEY = "wealthguide:sso:cookie-published";
const SSO_LOGOUT_KEY = "wealthguide:auth:logout-revision";
const SSO_SESSION_KEY = "wealthguide_auth_session";
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
const INVESTPRO_TURNSTILE_SITE_KEY = "0x4AAAAAACfugY8_m1CYTdzA";
const INVESTPRO_GOOGLE_CLIENT_ID = "863198523325-19bhib4bgobn5fl83kojjugbq069tcje.apps.googleusercontent.com";
let unifiedAuthBooted = false;

function turnstileSiteKey() {
  const configured = String(import.meta.env?.VITE_TURNSTILE_SITE_KEY || "").trim();
  if (configured) return configured;
  if (import.meta.env?.DEV) return TURNSTILE_TEST_SITE_KEY;
  return INVESTPRO_TURNSTILE_SITE_KEY;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function randomBase64Url(size = 32) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return bytesToBase64Url(new Uint8Array(digest));
}

function cleanStudioUrl() {
  const url = new URL(window.location.href);
  ["sso_code", "sso_error", "state", "sso_bootstrapped", "auth"].forEach((key) => url.searchParams.delete(key));
  return url.toString();
}

function stripSsoParams() {
  const url = new URL(window.location.href);
  ["sso_code", "sso_error", "state", "sso_bootstrapped"].forEach((key) => url.searchParams.delete(key));
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function studioPlanMessage(lang, text) {
  return lang === "zh" || lang === "zh-Hant" ? text.zh : text.en;
}

function readUnifiedSession() {
  try {
    const session = JSON.parse(localStorage.getItem(SSO_SESSION_KEY) || "null");
    if (!session?.accessToken || !session?.user?.email) return null;
    return session;
  } catch {
    return null;
  }
}

function saveUnifiedSession(payload) {
  const picture = String(payload.user.picture || payload.user.avatar || "");
  const session = {
    accessToken: payload.access_token,
    tokenType: payload.token_type || "bearer",
    user: {
      id: payload.user.id,
      email: payload.user.email,
      name: payload.user.name || payload.user.email,
      ...(picture.startsWith("https://") ? { picture } : {}),
    },
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem(SSO_SESSION_KEY, JSON.stringify(session));
  return session;
}

async function exchangeSsoCode(code, state) {
  const raw = sessionStorage.getItem(SSO_STATE_KEY);
  if (!raw) return null;
  const stored = JSON.parse(raw);
  if (stored.state !== state) return null;
  const logoutRevision = stored.logoutRevision ?? null;
  if (localStorage.getItem(SSO_LOGOUT_KEY) !== logoutRevision) return null;
  const response = await fetch(`${studioAuthOrigin()}/api/auth/sso/token`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: stored.verifier,
      client_id: SSO_CLIENT,
      redirect_uri: stored.redirectUri,
    }),
  });
  const payload = response.ok ? await response.json() : null;
  if (sessionStorage.getItem(SSO_STATE_KEY) !== raw || localStorage.getItem(SSO_LOGOUT_KEY) !== logoutRevision) return null;
  sessionStorage.removeItem(SSO_STATE_KEY);
  stripSsoParams();
  if (!payload?.access_token || !payload?.user?.email) return null;
  sessionStorage.setItem(SSO_COOKIE_PUBLISHED_KEY, "1");
  return saveUnifiedSession(payload);
}

function assignSsoBootstrap(token) {
  if (!token || studioEmbedded() || pluginSession()) return false;
  sessionStorage.setItem(SSO_COOKIE_PUBLISHED_KEY, "1");
  const bootstrap = authUrl("/api/auth/sso/bootstrap");
  bootstrap.searchParams.set("token", token);
  bootstrap.searchParams.set("redirect_uri", cleanStudioUrl());
  window.location.assign(bootstrap.toString());
  return true;
}

function publishStudioCookie() {
  if (studioEmbedded() || sessionStorage.getItem(SSO_COOKIE_PUBLISHED_KEY) === "1") return;
  const session = readUnifiedSession();
  if (!session?.accessToken) return;
  sessionStorage.setItem(SSO_COOKIE_PUBLISHED_KEY, "1");
  fetch(`${studioAuthOrigin()}/api/auth/sso/bootstrap-token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.accessToken}`, accept: "application/json" },
  }).then((response) => (response.ok ? response.json() : null)).then((payload) => {
    if (!assignSsoBootstrap(payload?.sso_bootstrap_token)) sessionStorage.removeItem(SSO_COOKIE_PUBLISHED_KEY);
  }).catch(() => {
    sessionStorage.removeItem(SSO_COOKIE_PUBLISHED_KEY);
  });
}

async function restoreSsoFromUrl() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("sso_code");
  const state = url.searchParams.get("state") || "";
  if (url.searchParams.get("sso_error")) {
    sessionStorage.removeItem(SSO_STATE_KEY);
    sessionStorage.setItem(SSO_ATTEMPT_KEY, cleanStudioUrl());
    stripSsoParams();
    return null;
  }
  if (!code) return null;
  return exchangeSsoCode(code, state);
}

function studioEmbedded() {
  return window.__SKILL_STUDIO_EMBEDDED === true || window.parent !== window;
}

function openOutside(url) {
  let target = "";
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol === "http:" || parsed.protocol === "https:") target = parsed.toString();
  } catch {
    target = "";
  }
  if (!target) return;
  if (!studioEmbedded()) {
    window.location.assign(target);
    return;
  }
  if (typeof window.__SKILL_STUDIO_OPEN === "function") {
    window.__SKILL_STUDIO_OPEN(target);
    return;
  }
  if (window.parent !== window) window.parent.postMessage({ type: "skill-studio-open-external", url: target }, "*");
}

async function startSilentSso() {
  if (studioEmbedded() || pluginSession()) return;
  if (readUnifiedSession()) return;
  const redirectUri = cleanStudioUrl();
  if (sessionStorage.getItem(SSO_ATTEMPT_KEY) === redirectUri) return;
  const verifier = randomBase64Url(48);
  const state = randomBase64Url(24);
  const logoutRevision = localStorage.getItem(SSO_LOGOUT_KEY);
  const pending = JSON.stringify({ state, verifier, redirectUri, logoutRevision });
  sessionStorage.setItem(SSO_STATE_KEY, pending);
  sessionStorage.setItem(SSO_ATTEMPT_KEY, redirectUri);
  const challenge = await pkceChallenge(verifier);
  if (readUnifiedSession() || sessionStorage.getItem(SSO_STATE_KEY) !== pending) return;
  const authorize = authUrl("/api/auth/sso/authorize");
  authorize.searchParams.set("client_id", SSO_CLIENT);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("prompt", "none");
  window.location.assign(authorize.toString());
}

function ideHostOrigin() {
  if (pluginSession()) return window.location.origin;
  return HOST;
}

async function hostCall(pathname, body) {
  try {
    const response = await fetch(`${ideHostOrigin()}${pathname}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    return await response.json();
  } catch {
    return { ok: false, message: "The local IDE host is not running." };
  }
}

const PREVIEW_ROOT = "/tmp/skill-studio-preview";

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function fileMatches(file, pattern) {
  const target = pattern.includes("/") ? String(file || "") : String(file || "").split("/").pop();
  const body = String(pattern || "").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${body}$`, "i").test(target || "");
}

function editorOwnerFor(file, editors, extensions, languages, views) {
  const custom = (editors || []).find((editor) => (editor.patterns || []).some((pattern) => fileMatches(file, pattern)));
  const language = (languages || []).find((item) => (item.extensions || []).some((ext) => String(file || "").toLowerCase().endsWith(ext)));
  const named = (extensions || []).find((item) => item.enabled !== false && (item.id === custom?.extensionId || item.name === custom?.extensionName || (language && item.name === language.owner)));
  if (!custom && !named) return null;
  const view = (views || []).find((item) => item.extensionId === (named?.id || custom?.extensionId) || item.extensionName === (named?.name || custom?.extensionName));
  const commands = named?.commands || [];
  if (!custom && !commands.length && !view) return null;
  return { name: custom?.name || named?.name || language?.owner || "", commands, view: view || null };
}

function engineLabel(engine, chinese) {
  if (engine === "pyright") return "Pyright";
  if (engine === "tsserver") return "TypeScript";
  if (engine === "rust-analyzer") return "rust-analyzer";
  return chinese ? "语言服务" : "Language server";
}

function lspLanguage(file) {
  const name = String(file || "").toLowerCase();
  if (name.endsWith(".py")) return "python";
  if (name.endsWith(".rs")) return "rust";
  if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name)) return "typescript";
  if (name.endsWith(".go")) return "go";
  if (name.endsWith(".java")) return "java";
  if (/\.(c|h)$/.test(name)) return "c";
  if (/\.(cpp|cc|cxx|hpp|hh|hxx)$/.test(name)) return "cpp";
  if (name.endsWith(".php")) return "php";
  if (name.endsWith(".rb")) return "ruby";
  if (/\.(pl|pm)$/.test(name)) return "perl";
  if (/\.(sh|bash)$/.test(name)) return "shell";
  if (name.endsWith(".lua")) return "lua";
  if (name.endsWith(".swift")) return "swift";
  if (/\.(kt|kts)$/.test(name)) return "kotlin";
  if (name.endsWith(".css")) return "css";
  if (/\.html?$/.test(name)) return "html";
  if (name.endsWith(".xml")) return "xml";
  if (name.endsWith(".sql")) return "sql";
  if (name.endsWith(".json")) return "json";
  if (/\.ya?ml$/.test(name)) return "yaml";
  return "";
}

function applyRangeEdits(text, edits) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const offset = (line, character) => {
    let at = 0;
    for (let index = 0; index < line; index += 1) at += (lines[index]?.length || 0) + 1;
    return at + character;
  };
  let source = lines.join("\n");
  [...edits].sort((left, right) => offset(right.start.line, right.start.character) - offset(left.start.line, left.start.character)).forEach((edit) => {
    const start = offset(edit.start.line, edit.start.character);
    const end = offset(edit.end.line, edit.end.character);
    source = `${source.slice(0, start)}${edit.text}${source.slice(end)}`;
  });
  return source;
}

let watchEvalQueue = Promise.resolve();

const FOLDER_ROOTS = ["/Users/chuan", "/tmp", "/Volumes", "/opt", "/usr/local"];
let studioClip = "";
let termPasteApplied = false;

function gitSnapshot(diff, history) {
  return {
    status: diff.status || diff.message || "",
    diff: [diff.diff, diff.staged].filter(Boolean).join("\n"),
    worktree: diff.diff || "",
    branch: history.branch,
    log: history.log,
    graph: history.graph || "",
    branches: history.branches || [],
    entries: parseGitStatus(diff.status || ""),
    commitStat: "",
  };
}

function markedBlock(output, mark) {
  const lines = String(output || "").split("\n");
  const at = lines.findLastIndex((line) => line.trim() === mark);
  return at < 0 ? "" : lines.slice(at + 1).join("\n").trim();
}

function gitFileLines(text, path) {
  const wanted = String(path || "");
  if (!wanted) return [];
  const lines = String(text || "").split("\n");
  const kept = [];
  let take = false;
  for (const line of lines) {
    const header = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
    if (header) {
      take = header[1] === wanted || header[2] === wanted;
      continue;
    }
    if (!take || line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ")) continue;
    kept.push(line);
    if (kept.length >= 120) break;
  }
  return kept;
}

function parseGitStatus(status) {
  return String(status || "").split("\n").map((line) => line.replace(/\r$/, "")).filter((line) => line.length >= 4).map((line) => {
    const collapsed = /^[MADRCU?] [^ ]/.test(line);
    const code = collapsed ? ` ${line[0]}` : line.slice(0, 2);
    const raw = (collapsed ? line.slice(2) : line.slice(3)).trim().replace(/^"|"$/g, "");
    const path = raw.includes(" -> ") ? raw.split(" -> ").pop() : raw;
    const conflict = /^(UU|AA|DD|AU|UA|DU|UD)$/.test(code);
    const untracked = code === "??";
    return {
      code,
      path,
      conflict,
      untracked,
      staged: !untracked && !conflict && code[0] !== " " && code[0] !== "?",
      unstaged: !conflict && (untracked || (code[1] !== " " && code[1] !== "?")),
    };
  }).filter((item) => item.path && !item.path.split("/").includes(".."));
}

function resolveConflict(text, which) {
  return String(text || "").replace(/^<<<<<<<[^\n]*\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>>[^\n]*\n/gm, (_, ours, theirs) => {
    if (which === "ours") return ours;
    if (which === "theirs") return theirs;
    return `${ours}${theirs}`;
  });
}

const LINE_DEBUG = new Set(["js", "shell", "sql", "ruby", "perl", "html", "json", "yaml", "css"]);

function clonePluginMessage(value) {
  if (value == null) return undefined;
  try {
    const text = JSON.stringify(value);
    if (!text || text.length > 200000) return undefined;
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function runtimeFor(path) {
  const file = String(path || "");
  if (/\.sql$/i.test(file)) return { kind: "sql", label: "SQL" };
  if (/\.rb$/i.test(file)) return { kind: "ruby", label: "Ruby", bin: "ruby" };
  if (/\.pl$/i.test(file)) return { kind: "perl", label: "Perl", bin: "perl" };
  if (/\.html?$/i.test(file)) return { kind: "html", label: "HTML" };
  if (/\.json$/i.test(file)) return { kind: "json", label: "JSON" };
  if (/\.ya?ml$/i.test(file)) return { kind: "yaml", label: "YAML" };
  if (/\.css$/i.test(file)) return { kind: "css", label: "CSS" };
  return null;
}

function sqlUnitHit(unit, stops) {
  const count = String(unit?.text || "").split("\n").length;
  for (let offset = 0; offset < count; offset += 1) {
    if (stops.has(unit.line + offset)) return true;
  }
  return false;
}

function htmlScriptUnits(source) {
  const text = String(source || "").replace(/\r\n/g, "\n");
  const units = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = pattern.exec(text))) {
    if (/\bsrc\s*=/i.test(match[1] || "")) continue;
    const tagLine = text.slice(0, match.index).split("\n").length;
    match[2].split("\n").forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) return;
      units.push({ line: tagLine + index, text: line });
    });
  }
  return units;
}

function htmlDebugDocument(source) {
  const stripped = String(source || "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const bridge = `<script>
window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (!data || data.type !== "studio-html") return;
  let value = "";
  let error = "";
  try {
    const result = (0, eval)(String(data.code || ""));
    value = typeof result === "string" ? result : JSON.stringify(result);
  } catch (err) {
    error = String(err && err.message || err);
  }
  parent.postMessage({ type: "studio-html-result", id: data.id, value: String(value || ""), error: error }, "*");
});
</script>`;
  if (/<\/body>/i.test(stripped)) return stripped.replace(/<\/body>/i, `${bridge}</body>`);
  return `${stripped}${bridge}`;
}

function nextRunnable(lines, from, kind) {
  for (let index = Math.max(0, from); index < lines.length; index += 1) {
    const trimmed = String(lines[index] || "").trim();
    if (!trimmed) continue;
    if (kind === "js" && (/^\/\//.test(trimmed) || /^\/\*/.test(trimmed) || /^\*/.test(trimmed))) continue;
    if ((kind === "shell" || kind === "ruby" || kind === "perl") && trimmed.startsWith("#")) continue;
    if (kind === "sql" && (trimmed.startsWith("--") || trimmed.startsWith("/*"))) continue;
    return index + 1;
  }
  return 0;
}

const JS_DEBUG_PAGE = `<!doctype html><meta charset="utf-8"><script>
const hidden = new Set(Object.getOwnPropertyNames(window));
const output = [];
console.log = (...args) => { output.push(args.map((item) => { try { return typeof item === "string" ? item : JSON.stringify(item); } catch (error) { return String(item); } }).join(" ")); };
function shown(value) {
  try { return typeof value === "string" ? value : JSON.stringify(value); }
  catch (error) { return String(value); }
}
window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "studio-debug") return;
  let error = "";
  let stack = "";
  let value = "";
  try {
    const result = eval(String(data.code || ""));
    if (data.mode === "eval") value = shown(result);
  }
  catch (err) { error = String(err && err.message || err); stack = String(err && err.stack || ""); }
  const locals = Object.getOwnPropertyNames(window).filter((key) => !hidden.has(key)).map((key) => {
    return key + " = " + String(shown(window[key])).slice(0, 180);
  }).join("\\n");
  parent.postMessage({ type: "studio-debug-result", id: data.id, error, locals, stack, value, output: output.join("\\n") }, "*");
});
</script>`;

function callFrames(path, line, text) {
  const rows = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const current = Math.max(1, Math.min(rows.length || 1, Number(line) || 1));
  const nameAt = (index) => {
    const row = rows[index] || "";
    const match = row.match(/^\s*(?:export\s+)?(?:async\s+)?(?:def|class|function)\s+([A-Za-z_]\w*)/);
    return match ? match[1] : "";
  };
  const frames = [`${path}:${current} ${nameAt(current - 1) || "paused"}`];
  for (let index = current - 2; index >= 0 && frames.length < 8; index -= 1) {
    const name = nameAt(index);
    if (name) frames.push(`${path}:${index + 1} ${name}`);
  }
  return frames.join("\n");
}

function findSymbol(files, word, fromPath = "") {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`^\\s*(?:async\\s+)?(?:def|class|function)\\s+${escaped}\\b`),
    new RegExp(`^\\s*(?:export\\s+)?(?:async\\s+)?(?:function|class)\\s+${escaped}\\b`),
    new RegExp(`^\\s*(?:const|let|var)\\s+${escaped}\\b`),
    new RegExp(`^\\s*${escaped}\\s*=`),
    new RegExp(`^${escaped}\\s*:`),
  ];
  const locate = (filePath) => {
    const body = files[filePath];
    if (typeof body !== "string" || body.startsWith("data:")) return null;
    const rows = body.replace(/\r\n/g, "\n").split("\n");
    const index = rows.findIndex((line) => patterns.some((pattern) => pattern.test(line)));
    if (index < 0) return null;
    return { path: filePath, line: index + 1, col: Math.max(0, rows[index].indexOf(word)) + 1 };
  };
  const order = [fromPath, ...Object.keys(files).filter((path) => path !== fromPath)];
  for (const filePath of order) {
    const found = locate(filePath);
    if (found) return found;
  }
  const source = String(files[fromPath] || "");
  const imported = source.match(new RegExp(`^\\s*(?:from\\s+([\\w.]+)\\s+import\\s+[^\\n]*\\b${escaped}\\b|import\\s+${escaped}\\b)`, "m"));
  if (!imported) return null;
  const moduleName = (imported[1] || word).replace(/\./g, "/");
  const modulePath = Object.keys(files).find((path) => path === `${moduleName}.py` || path.endsWith(`/${moduleName}.py`) || path === `${word}.py` || path.endsWith(`/${word}.py`));
  if (!modulePath) return null;
  return locate(modulePath) || { path: modulePath, line: 1, col: 1 };
}

function scriptIsProgram(source) {
  return /if\s+__name__\s*==/.test(String(source || "")) || /^\s*(?:print|raise|sys\.exit)\s*\(/m.test(String(source || ""));
}

function isPythonTest(path) {
  return /\/tests\/[^/]+\.py$/.test(path) || /(^|\/)test_[^/]+\.py$/.test(path);
}

function porcelainPaths(text) {
  return String(text || "").split("\n").map((line) => line.slice(3).trim()).filter((item) => item && !item.startsWith(".git"));
}

function ensureMedia(fileMap) {
  const files = { ...(fileMap || {}) };
  if (files["my-skill/SKILL.md"] == null) return files;
  ["my-skill/assets/badge.svg", "my-skill/assets/page.html", "my-skill/assets/notes.csv"].forEach((path) => {
    if (files[path] == null && SAMPLE_FILES[path] != null) files[path] = SAMPLE_FILES[path];
  });
  if (String(files["my-skill/assets/page.html"] || "").includes("from Display")) {
    files["my-skill/assets/page.html"] = SAMPLE_FILES["my-skill/assets/page.html"];
  }
  return files;
}

function diffLines(before, after) {
  const a = String(before ?? "").replace(/\n$/, "").split("\n");
  const b = String(after ?? "").replace(/\n$/, "").split("\n");
  if (!String(before ?? "").length) return { rows: b.map((text) => ({ kind: "add", text })), adds: b.length, dels: 0 };
  if (a.length * b.length > 20000) {
    return { rows: [...a.slice(0, 6).map((text) => ({ kind: "del", text })), ...b.slice(0, 8).map((text) => ({ kind: "add", text }))], adds: b.length, dels: a.length };
  }
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const rows = [];
  let i = 0;
  let j = 0;
  let adds = 0;
  let dels = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      rows.push({ kind: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ kind: "del", text: a[i] });
      dels += 1;
      i += 1;
    } else {
      rows.push({ kind: "add", text: b[j] });
      adds += 1;
      j += 1;
    }
  }
  while (i < a.length) {
    rows.push({ kind: "del", text: a[i] });
    dels += 1;
    i += 1;
  }
  while (j < b.length) {
    rows.push({ kind: "add", text: b[j] });
    adds += 1;
    j += 1;
  }
  return { rows, adds, dels };
}

function reviewHunks(rows) {
  const keep = new Set();
  rows.forEach((row, index) => {
    if (row.kind === "same") return;
    for (let cursor = Math.max(0, index - 1); cursor <= Math.min(rows.length - 1, index + 1); cursor += 1) keep.add(cursor);
  });
  const shown = [];
  let skipped = false;
  rows.forEach((row, index) => {
    if (!keep.has(index)) {
      skipped = true;
      return;
    }
    if (skipped) {
      shown.push({ kind: "skip", text: "…" });
      skipped = false;
    }
    shown.push(row);
  });
  return shown.slice(0, 18);
}

function mediaKind(path, content = "") {
  const name = String(path || "").split("/").pop().toLowerCase();
  const ext = name.includes(".") ? name.split(".").pop() : "";
  const text = String(content || "");
  if (text.startsWith("data:image/") || ["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg"].includes(ext)) return "image";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "csv") return "csv";
  if (text.startsWith("data:application/pdf") || ext === "pdf") return "pdf";
  if (text.startsWith("data:video/") || ["mp4", "webm", "mov"].includes(ext)) return "video";
  if (text.startsWith("data:audio/") || ["mp3", "wav", "ogg"].includes(ext)) return "audio";
  if (text.startsWith("data:")) return "binary";
  return "text";
}

function textFileEditable(path, content = "") {
  if (!path) return false;
  const kind = mediaKind(path, content);
  return kind === "text" || kind === "markdown" || kind === "html" || kind === "csv";
}

function readWorkspace() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(WORKSPACE_KEY) || "null");
    if (!raw || typeof raw.files !== "object" || !raw.files) return null;
    const files = {};
    Object.entries(raw.files).forEach(([path, text]) => {
      if (typeof path === "string" && path && !path.includes("..") && typeof text === "string" && text.length < 200000) files[path] = text;
    });
    if (!Object.keys(files).length) return null;
    const tabs = Array.isArray(raw.tabs) ? raw.tabs.filter((path) => typeof path === "string" && Object.prototype.hasOwnProperty.call(files, path)) : [];
    const active = typeof raw.active === "string" && Object.prototype.hasOwnProperty.call(files, raw.active) ? raw.active : "";
    return {
      files,
      folders: Array.isArray(raw.folders) ? raw.folders.filter((path) => typeof path === "string" && !path.includes("..")) : [],
      tabs,
      active: tabs.includes(active) ? active : "",
      treeOpen: raw.treeOpen && typeof raw.treeOpen === "object" ? raw.treeOpen : {},
      recent: Array.isArray(raw.recent) ? raw.recent.filter((item) => typeof item === "string").slice(0, 10) : [],
    };
  } catch {
    return null;
  }
}

function parseExpr(source, env) {
  let s = String(source).trimStart();
  const primary = parsePrimary(s, env);
  s = primary.rest.trimStart();
  let value = primary.value;
  while (s.startsWith(".")) {
    const method = s.slice(1).match(/^([A-Za-z_]\w*)\s*\(/);
    if (!method) throw new Error(`Unsupported expression: ${s}`);
    s = s.slice(method[0].length + 1).trimStart();
    const args = [];
    if (!s.startsWith(")")) {
      while (s.length) {
        const arg = parseExpr(s, env);
        args.push(arg.value);
        s = arg.rest.trimStart();
        if (s.startsWith(",")) {
          s = s.slice(1).trimStart();
          continue;
        }
        break;
      }
    }
    if (!s.startsWith(")")) throw new Error("Missing )");
    s = s.slice(1);
    value = callPyMethod(value, method[1], args);
    s = s.trimStart();
  }
  if (s.startsWith("or ") || s === "or") {
    const right = parseExpr(s.slice(2), env);
    return { value: value || right.value, rest: right.rest };
  }
  return { value, rest: s };
}

function parsePrimary(source, env) {
  let s = source.trimStart();
  if (s.startsWith("f\"") || s.startsWith("f'")) {
    const quote = s[1];
    let index = 2;
    let out = "";
    while (index < s.length && s[index] !== quote) {
      if (s[index] === "{") {
        const end = s.indexOf("}", index);
        if (end < 0) throw new Error("Unclosed f-string");
        out += env[s.slice(index + 1, end).trim()] ?? "";
        index = end + 1;
      } else {
        out += s[index];
        index += 1;
      }
    }
    return { value: out, rest: s.slice(index + 1) };
  }
  if (s.startsWith("\"") || s.startsWith("'")) {
    const quote = s[0];
    let index = 1;
    let out = "";
    while (index < s.length && s[index] !== quote) {
      if (s[index] === "\\") {
        index += 1;
        out += s[index] || "";
      } else out += s[index];
      index += 1;
    }
    return { value: out, rest: s.slice(index + 1) };
  }
  if (s.startsWith("{")) {
    s = s.slice(1).trimStart();
    const obj = {};
    if (s.startsWith("}")) return { value: obj, rest: s.slice(1) };
    while (s.length) {
      const key = parseExpr(s, env);
      s = key.rest.trimStart();
      if (!s.startsWith(":")) throw new Error("Expected :");
      const val = parseExpr(s.slice(1), env);
      obj[String(key.value)] = val.value;
      s = val.rest.trimStart();
      if (s.startsWith(",")) {
        s = s.slice(1).trimStart();
        if (s.startsWith("}")) return { value: obj, rest: s.slice(1) };
        continue;
      }
      if (s.startsWith("}")) return { value: obj, rest: s.slice(1) };
      throw new Error("Expected }");
    }
  }
  const call = s.match(/^str\s*\(/);
  if (call) {
    const inner = parseExpr(s.slice(call[0].length), env);
    const rest = inner.rest.trimStart();
    if (!rest.startsWith(")")) throw new Error("Missing )");
    return { value: String(inner.value), rest: rest.slice(1) };
  }
  if (/^True(?!\w)/.test(s)) return { value: true, rest: s.slice(4) };
  if (/^False(?!\w)/.test(s)) return { value: false, rest: s.slice(5) };
  if (/^None(?!\w)/.test(s)) return { value: null, rest: s.slice(4) };
  const ident = s.match(/^[A-Za-z_]\w*/);
  if (ident) return { value: env[ident[0]], rest: s.slice(ident[0].length) };
  throw new Error(`Unsupported expression: ${s}`);
}

function callPyMethod(value, name, args) {
  if (name === "strip") return String(value ?? "").trim();
  if (name === "get") {
    const key = args[0];
    if (value && Object.prototype.hasOwnProperty.call(value, key)) return value[key];
    return args.length > 1 ? args[1] : undefined;
  }
  throw new Error(`Unsupported method: ${name}`);
}

function problemLine(source, message) {
  const lines = String(source || "").split("\n");
  const quoted = String(message || "").match(/Unsupported line: (.+)$/);
  if (quoted) {
    const index = lines.findIndex((line) => line.trim() === quoted[1]);
    if (index >= 0) return index + 1;
  }
  const defined = lines.findIndex((line) => /^def\s+run\s*\(/.test(line));
  return defined >= 0 ? defined + 1 : 1;
}

function formatPy(value) {
  if (value == null) return "None";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function runPythonSkill(source, input) {
  const lines = String(source || "").split(/\r?\n/);
  let inputValue = input ?? {};
  const mainLine = lines.find((line) => /^\s*print\s*\(\s*run\s*\(/.test(line));
  if (mainLine) {
    const match = mainLine.match(/run\s*\((.*)\)\s*\)\s*$/);
    if (match) inputValue = parseExpr(match[1], {}).value;
  }
  const start = lines.findIndex((line) => /^def\s+run\s*\(/.test(line));
  if (start < 0) return { ok: false, output: "scripts/main.py has no run(data) function." };
  const argName = lines[start].match(/^def\s+run\s*\(\s*([A-Za-z_]\w*)/)?.[1] || "data";
  const env = { data: inputValue, [argName]: inputValue };
  try {
    for (let index = start + 1; index < lines.length; index += 1) {
      const raw = lines[index];
      if (raw.trim() && !/^\s+/.test(raw) && !raw.trim().startsWith("#")) break;
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      if (line.startsWith("return ")) {
        const parsed = parseExpr(line.slice(7), env);
        if (parsed.rest.trim()) return { ok: false, output: `Unsupported line: ${line}` };
        return { ok: true, output: formatPy(parsed.value) };
      }
      const assign = line.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
      if (!assign) return { ok: false, output: `Unsupported line: ${line}` };
      const parsed = parseExpr(assign[2], env);
      if (parsed.rest.trim()) return { ok: false, output: `Unsupported line: ${line}` };
      env[assign[1]] = parsed.value;
    }
  } catch (error) {
    return { ok: false, output: error.message || "Run failed" };
  }
  return { ok: false, output: "run(data) did not return a value." };
}

function skillScript(files, activePath) {
  const root = activePath && activePath.includes("/") ? activePath.split("/")[0] : "";
  const path = [root ? `${root}/scripts/main.py` : "", "scripts/main.py", activePath && String(activePath).endsWith(".py") ? activePath : ""].find((item) => item && Object.prototype.hasOwnProperty.call(files, item)) || "";
  let input = { name: "World" };
  const example = root ? `${root}/assets/example.json` : "assets/example.json";
  if (files[example]) {
    try { input = JSON.parse(files[example]); } catch { /* the script's own call supplies the input */ }
  }
  return { path, root: root || "skill", source: path ? String(files[path]) : "", input };
}

function skillPlan(files, active) {
  const keys = Object.keys(files || {});
  const root = (active && active.includes("/") ? active.split("/")[0] : "") || (keys.find((path) => path.endsWith("/skill.yaml")) || "").split("/")[0];
  const yamlPath = [root ? `${root}/skill.yaml` : "", "skill.yaml"].find((path) => path && Object.prototype.hasOwnProperty.call(files, path)) || "";
  const steps = [];
  if (yamlPath) {
    let inSteps = false;
    let current = null;
    String(files[yamlPath]).split(/\r?\n/).forEach((line, index) => {
      if (!inSteps) {
        if (/^steps:\s*$/.test(line)) inSteps = true;
        return;
      }
      if (line.trim() && !/^\s/.test(line)) {
        inSteps = false;
        return;
      }
      const id = line.match(/^\s+-\s+id:\s*(\S+)/);
      if (id) {
        current = { id: id[1], title: id[1].replace(/_/g, " "), path: yamlPath, line: index + 1 };
        steps.push(current);
        return;
      }
      if (!current) return;
      const description = line.match(/^\s+description:\s*(.+)/);
      const target = line.match(/^\s+(script|reference|file):\s*(\S+)/);
      if (description) current.title = description[1].trim().replace(/^['"]|['"]$/g, "");
      if (target) {
        const rel = target[2].replace(/^['"]|['"]$/g, "");
        const path = root ? `${root}/${rel}` : rel;
        const file = rel.split("/").pop();
        if (current.title === current.id.replace(/_/g, " ")) current.title = target[1] === "script" ? `Run ${file}` : file;
        if (Object.prototype.hasOwnProperty.call(files, path)) {
          current.path = path;
          const defined = String(files[path]).split(/\r?\n/).findIndex((row) => /^def\s+\w+\s*\(/.test(row));
          current.line = defined >= 0 ? defined + 1 : 1;
        }
      }
    });
  }
  if (!steps.length) {
    const skillPath = [root ? `${root}/SKILL.md` : "", "SKILL.md"].find((path) => path && Object.prototype.hasOwnProperty.call(files, path)) || "";
    outlineItems(skillPath, files[skillPath]).forEach((item) => {
      steps.push({ id: `${skillPath}:${item.line}`, title: item.text, path: skillPath, line: item.line });
    });
  }
  const entry = skillScript(files, active || (root ? `${root}/SKILL.md` : ""));
  const sourceLines = String(entry.source || "").split(/\r?\n/);
  const defined = sourceLines.findIndex((line) => /^def\s+\w+\s*\(/.test(line));
  return {
    steps: steps.slice(0, 12),
    entryPath: entry.path,
    entryLine: defined >= 0 ? defined + 1 : 1,
    entryName: sourceLines[defined]?.match(/^def\s+([A-Za-z_]\w*)/)?.[1] || "run",
  };
}

const FLOW_STEPS = [
  { id: "validate_input", title: "Validate Input", sentence: "Validate customer input data." },
  { id: "create_account", title: "Create Account", sentence: "Create account and profile." },
  { id: "send_welcome_email", title: "Send Welcome Email", sentence: "Send welcome email." },
  { id: "sync_data", title: "Sync Data", sentence: "Sync customer data to CRM." },
];

function stamp() {
  const now = new Date();
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (value) => String(value).padStart(2, "0");
  return `${months[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function inlineChange(source, text) {
  const phrase = (String(text).match(/["']([^"']+)["']/)?.[1] || String(text)).replace(/\s+/g, " ").trim().slice(0, 80);
  const safe = phrase.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const lines = String(source).replace(/\n$/, "").split("\n");
  const rows = [];
  let added = 0;
  let removed = 0;
  let changed = 0;
  let sawGreeting = false;
  for (const line of lines) {
    if (line.includes('note = "draft"')) {
      rows.push({ kind: "del", text: line });
      removed += 1;
      continue;
    }
    if (!sawGreeting && line.includes('greeting = f"Hello')) {
      sawGreeting = true;
      rows.push({ kind: "change", text: `    greeting = f"Hello, {name}! ${safe}"` });
      changed += 1;
      continue;
    }
    if (line.includes('message = f"{greeting}')) {
      rows.push({ kind: "del", text: line });
      removed += 1;
      rows.push({ kind: "add", text: `    message = f"{greeting} ${safe}."` });
      added += 1;
      continue;
    }
    rows.push({ kind: "same", text: line });
  }
  if (sawGreeting && !rows.some((row) => row.kind === "add")) {
    rows.push({ kind: "add", text: `    message = f"{greeting} ${safe}."` });
    added += 1;
  }
  if (!sawGreeting) {
    if (lines[0]) {
      rows[0] = { kind: "change", text: lines[0] };
      changed += 1;
    }
    const blank = rows.findIndex((row) => row.kind === "same" && row.text.trim() === "");
    if (blank >= 0) {
      rows[blank] = { kind: "del", text: rows[blank].text || " " };
      removed += 1;
    }
    rows.push({ kind: "add", text: safe });
    added += 1;
  }
  const next = `${rows.filter((row) => row.kind !== "del").map((row) => row.text).join("\n")}\n`;
  return { next, rows, added, removed, changed, total: added + removed + changed };
}

function indexTree(paths) {
  const root = { path: "", dirs: new Map(), files: [] };
  for (const filePath of orderedPaths(paths)) {
    const parts = filePath.split("/");
    let node = root;
    for (let index = 0; index < parts.length - 1; index += 1) {
      const path = parts.slice(0, index + 1).join("/");
      if (!node.dirs.has(parts[index])) node.dirs.set(parts[index], { name: parts[index], path, dirs: new Map(), files: [] });
      node = node.dirs.get(parts[index]);
    }
    node.files.push(filePath);
  }
  return root;
}

function Chevron({ open }) {
  return (
    <svg className={`chev${open ? " is-open" : ""}`} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M5 3.2 9 7 5 10.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RowIcon({ name }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": true, fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" };
  if (name === "history") {
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="5.2" />
        <path d="M8 5.2V8l2 1.4" />
      </svg>
    );
  }
  if (name === "preview") {
    return (
      <svg {...common}>
        <path d="M3 4.5h10M3 8h10M3 11.5h6" />
      </svg>
    );
  }
  if (name === "run") {
    return (
      <svg {...common}>
        <path d="M6 4.5v7l5.5-3.5z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M6.2 8H13M10.2 5.2 13 8l-2.8 2.8M3 4.2h3.2v7.6H3z" />
    </svg>
  );
}

function QuietRow({ icon, label, open, onClick }) {
  return (
    <button type="button" className={`quiet-row${open ? " is-open" : ""}`} aria-expanded={open} onClick={onClick}>
      <RowIcon name={icon} />
      <span>{label}</span>
      <Chevron open={open} />
    </button>
  );
}

function FolderBranch({ node, projectId, activeProject, active, writing, expanded, onToggle, onOpen, onMenu, depth }) {
  return (
    <>
      {[...node.dirs.values()].map((dir) => {
        const key = `${projectId}:${dir.path}`;
        const open = expanded.has(key);
        const skill = dir.files.some((file) => file === `${dir.path}/SKILL.md`);
        return (
          <div key={key}>
            <button type="button" className={`tree-dir${skill ? " is-skill" : ""}`} style={{ paddingLeft: 8 + depth * 14 }} aria-expanded={open} onClick={() => onToggle(key)}>
              <Chevron open={open} />
              <span>{dir.name}</span>
            </button>
            {open ? (
              <FolderBranch
                node={dir}
                projectId={projectId}
                activeProject={activeProject}
                active={active}
                writing={writing}
                expanded={expanded}
                onToggle={onToggle}
                onOpen={onOpen}
                onMenu={onMenu}
                depth={depth + 1}
              />
            ) : null}
          </div>
        );
      })}
      {node.files.map((filePath) => {
        const here = projectId === activeProject && filePath === active;
        const pending = projectId === activeProject && (typeof writing?.has === "function" ? writing.has(filePath) : filePath === writing);
        return (
          <button
            key={filePath}
            type="button"
            className={`tree-file${here ? " is-active" : ""}${pending ? " is-writing" : ""}`}
            style={{ paddingLeft: 28 + depth * 14 }}
            onClick={() => onOpen(projectId, filePath)}
            onContextMenu={(event) => onMenu(event, projectId, filePath)}
          >
            {filePath.split("/").pop()}
          </button>
        );
      })}
    </>
  );
}

function excerpt(text) {
  const lines = String(text || "")
    .split("\n")
    .map((row) => row.trim())
    .filter((row) => row && row !== "---");
  return (lines[lines.length - 1] || "").slice(0, 88);
}

function collectFileHits(files, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return [];
  const hits = [];
  Object.keys(files || {}).forEach((path) => {
    String(files[path] || "").replace(/\r\n/g, "\n").split("\n").forEach((line, index) => {
      if (line.toLowerCase().includes(needle)) hits.push({ path, line: index + 1, text: line.trim().slice(0, 80) });
    });
  });
  return hits.slice(0, 40);
}

function indentUnit(label) {
  if (label === "Spaces: 4") return { tab: false, size: 4 };
  if (label === "Tabs") return { tab: true, size: 2 };
  return { tab: false, size: 2 };
}

function convertIndent(text, fromLabel, toLabel) {
  const from = indentUnit(fromLabel);
  const to = indentUnit(toLabel);
  return String(text || "").split("\n").map((line) => {
    const cr = line.endsWith("\r");
    const body = cr ? line.slice(0, -1) : line;
    const lead = (body.match(/^[ \t]*/) || [""])[0];
    if (!lead) return line;
    let cols = 0;
    for (const ch of lead) cols += ch === "\t" ? from.size : 1;
    const levels = from.tab ? lead.length : Math.floor(cols / from.size);
    const extra = from.tab ? 0 : cols % from.size;
    const nextLead = to.tab ? `${"\t".repeat(levels)}${" ".repeat(extra)}` : " ".repeat(levels * to.size + extra);
    return `${nextLead}${body.slice(lead.length)}${cr ? "\r" : ""}`;
  }).join("\n");
}

function convertEol(text, target) {
  const normalized = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  return target === "CRLF" ? normalized.replace(/\n/g, "\r\n") : normalized;
}

function fitsEncoding(text, label) {
  if (label !== "Latin-1") return true;
  return ![...String(text || "")].some((ch) => ch.codePointAt(0) > 255);
}

function readStoredFormat() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem("skill-studio-format") || "null");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function readStoredBookmarks() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem("skill-studio-bookmarks") || "[]");
    return Array.isArray(raw)
      ? raw.filter((item) => item && typeof item.path === "string" && Number(item.line) > 0).slice(0, 200)
      : [];
  } catch {
    return [];
  }
}

function termPieces(line) {
  const parts = [];
  const pattern = /\x1b\[([0-9;]*)m/g;
  let color = "";
  let bold = false;
  let last = 0;
  let match;
  const styleOf = () => [bold ? "term-bold" : "", color].filter(Boolean).join(" ");
  const source = String(line || "");
  while ((match = pattern.exec(source))) {
    if (match.index > last) parts.push({ text: source.slice(last, match.index), cls: styleOf() });
    const codes = match[1] ? match[1].split(";").map((item) => Number(item)) : [0];
    codes.forEach((code) => {
      if (code === 0) { color = ""; bold = false; }
      else if (code === 1) bold = true;
      else if (code === 22) bold = false;
      else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) color = `term-fg-${code}`;
      else if (code === 39) color = "";
    });
    last = match.index + match[0].length;
  }
  if (last < source.length) parts.push({ text: source.slice(last), cls: styleOf() });
  return parts.length ? parts : [{ text: source, cls: "" }];
}

function columnInLine(event, lineEl) {
  const host = lineEl.querySelector?.(".code-text");
  const point = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  const node = point?.offsetNode;
  if (!host || !node || !host.contains(node)) return 1;
  let column = (point.offset || 0) + 1;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current && current !== node) {
    column += current.textContent?.length || 0;
    current = walker.nextNode();
  }
  return Math.max(1, column);
}

function pointInField(textarea, offset) {
  const style = getComputedStyle(textarea);
  const div = document.createElement("div");
  ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing"].forEach((prop) => {
    div.style[prop] = style[prop];
  });
  div.style.position = "absolute";
  div.style.visibility = "hidden";
  div.style.whiteSpace = "pre-wrap";
  div.style.overflowWrap = "anywhere";
  div.style.width = `${Math.max(0, textarea.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0))}px`;
  div.textContent = textarea.value.slice(0, Math.max(0, offset));
  const span = document.createElement("span");
  span.textContent = "\u200b";
  div.appendChild(span);
  document.body.appendChild(div);
  const point = { left: span.offsetLeft, top: span.offsetTop, height: span.offsetHeight || parseFloat(style.lineHeight) || 20 };
  div.remove();
  return point;
}

function measureCarets(textarea, ranges) {
  const style = getComputedStyle(textarea);
  const padLeft = parseFloat(style.paddingLeft) || 0;
  const padTop = parseFloat(style.paddingTop) || 0;
  const width = textarea.clientWidth;
  const height = textarea.clientHeight;
  return ranges.map((range) => {
    const start = pointInField(textarea, range.start);
    const end = range.end === range.start ? start : pointInField(textarea, range.end);
    const top = padTop + end.top - textarea.scrollTop;
    const left = padLeft + end.left - textarea.scrollLeft;
    const line = end.height || 20;
    if (top < -line || top > height || left < -4 || left > width) return null;
    const sameLine = Math.abs(start.top - end.top) < 2;
    const selLeft = padLeft + start.left - textarea.scrollLeft;
    return {
      key: `${range.start}:${range.end}`,
      top: Math.round(top),
      left: Math.round(left),
      height: Math.round(line),
      sel: range.end > range.start && sameLine ? {
        top: Math.round(padTop + start.top - textarea.scrollTop),
        left: Math.round(selLeft),
        width: Math.max(2, Math.round(left - selLeft)),
        height: Math.round(line),
      } : null,
    };
  }).filter(Boolean);
}

function EditHighlight({ path, content }) {
  const lines = highlightLines(String(content ?? ""), path);
  return (
    <pre className={`edit-highlight is-${highlightKind(path)}`} aria-hidden="true">
      {lines.map((parts, index) => (
        <span className="edit-line" key={index}>
          {parts.some((part) => part.text) ? parts.map((part, partIndex) => (
            <span key={partIndex} className={part.cls || undefined}>{part.text}</span>
          )) : "\u200b"}
        </span>
      ))}
    </pre>
  );
}

function syncEditLayer(field) {
  const layer = field?.parentElement?.querySelector(".edit-highlight");
  if (!layer) return;
  layer.scrollTop = field.scrollTop;
  layer.scrollLeft = field.scrollLeft;
}

function CodeView({ path, content, rows, onCursor, cursorLine = 1, breaks = [], conditions = {}, marks = [], problems = [], onBreak, onHover }) {
  const shownContent = String(content || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = rows
    ? rows.map((row) => ({ kind: row.kind || "same", parts: highlightLines(row.text, path)[0] || [{ text: row.text, cls: "" }] }))
    : highlightLines(shownContent, path).map((parts) => ({ kind: "same", parts }));
  return (
    <div className="editor-code">
      <pre className={`code-view is-${highlightKind(path)}`} aria-label={path || "code"}>
        {lines.map((line, index) => {
          const text = line.parts.map((part) => part.text).join("");
          const indent = Math.min(6, Math.floor((text.match(/^ */)?.[0].length || 0) / 2));
          return (
            <div
              className={`code-line is-${line.kind}${index + 1 === cursorLine ? " is-current" : ""}${breaks.includes(index + 1) ? " is-break" : ""}${marks.includes(index + 1) ? " is-mark" : ""}${problems.some((item) => item.line === index + 1) ? " is-problem" : ""}`}
              title={problems.find((item) => item.line === index + 1)?.message || undefined}
              key={`${index}-${text}`}
              onClick={(event) => onCursor?.({ ln: index + 1, col: columnInLine(event, event.currentTarget) })}
              onMouseEnter={(event) => onHover?.(index + 1, columnInLine(event, event.currentTarget))}
              onMouseLeave={() => onHover?.(0, 0)}
            >
              <span className={`ln${breaks.includes(index + 1) ? " is-break" : ""}`} title={conditions[index + 1] ? conditions[index + 1] : undefined} onClick={(event) => { event.stopPropagation(); onBreak?.(index + 1, event); }}>{index + 1}</span>
              <span className="guides" aria-hidden="true">{Array.from({ length: indent }, (_, guide) => <i key={guide} />)}</span>
              <span className="code-text">
                {line.parts.map((part, partIndex) => (
                  <span key={partIndex} className={part.cls}>
                    {part.text || " "}
                  </span>
                ))}
              </span>
            </div>
          );
        })}
      </pre>
      <aside className="minimap" aria-hidden="true">
        {lines.slice(0, 80).map((line, index) => (
          <span key={index} className={index + 1 === cursorLine ? "is-current" : ""}>{line.parts.map((part) => part.text).join("").slice(0, 42) || " "}</span>
        ))}
      </aside>
    </div>
  );
}

function Glyph({ kind }) {
  if (kind === "folder") {
    return (
      <svg className="glyph is-folder" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M1.5 3.5h4l1.2 1.4H14.5v8.1h-13V3.5z" />
      </svg>
    );
  }
  if (kind === "py") {
    return (
      <svg className="glyph is-py" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M8 1.2c-2.4 0-2.3 1-2.3 1v1.2h2.4v.4H4.2S2 3.6 2 6.3 4 7.6 4 7.6h1.3V6.4s-.1-1.4 1.5-1.4h2.6s1.4.1 1.4-1.4V2.4S10.5 1.2 8 1.2zM6.6 2.3a.5.5 0 1 1 0 1 .5.5 0 0 1 0-1zM8 8.4c2.4 0 2.3-1 2.3-1V6.2H7.9v-.4h3.9S14 6 14 3.3 12 2 12 2h-1.3v1.2s.1 1.4-1.5 1.4H6.6S5.2 4.5 5.2 6v1.2s.2 1.2 2.8 1.2zm1.4 4.1a.5.5 0 1 1 0-1 .5.5 0 0 1 0 1z" />
      </svg>
    );
  }
  if (kind === "yaml") {
    return (
      <svg className="glyph is-yaml" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M3 1.5h7l3 3V14.5H3z" />
      </svg>
    );
  }
  if (kind === "json") {
    return (
      <svg className="glyph is-json" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="none" stroke="currentColor" strokeWidth="1.4" d="M6 3.2c-1.6 0-2 .8-2 2v1.4c0 .8-.4 1.2-1.2 1.4.8.2 1.2.6 1.2 1.4v1.4c0 1.2.4 2 2 2M10 3.2c1.6 0 2 .8 2 2v1.4c0 .8.4 1.2 1.2 1.4-.8.2-1.2.6-1.2 1.4v1.4c0 1.2-.4 2-2 2" />
      </svg>
    );
  }
  if (kind === "md") {
    return (
      <svg className="glyph is-md" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path fill="currentColor" d="M7.2 7h1.6v4.2H7.2zM8 4.2a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8z" />
      </svg>
    );
  }
  if (kind === "html" || kind === "image" || kind === "csv" || kind === "pdf") {
    return (
      <svg className={`glyph is-${kind}`} viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" d="M3 1.5h7l3 3V14.5H3z" />
      </svg>
    );
  }
  if (kind === "git") {
    return (
      <svg className="glyph is-git" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path stroke="currentColor" strokeWidth="1.4" d="M5 8h6" />
      </svg>
    );
  }
  return (
    <svg className="glyph is-txt" viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d="M3 1.5h7l3 3V14.5H3zM4.5 8h7M4.5 10.5h7" />
    </svg>
  );
}

function fileKind(name) {
  if (name === ".gitignore") return "git";
  const ext = name.split(".").pop();
  if (ext === "py") return "py";
  if (ext === "yaml" || ext === "yml") return "yaml";
  if (ext === "json") return "json";
  if (ext === "md") return "md";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "csv") return "csv";
  if (ext === "pdf") return "pdf";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg"].includes(ext)) return "image";
  return "txt";
}

function langLabel(path) {
  const name = String(path || "").split("/").pop() || "";
  if (/\.(js|mjs|cjs|jsx|ts|tsx)$/i.test(name)) return "JavaScript";
  if (/\.(sh|bash|zsh)$/i.test(name)) return "Shell";
  const kind = fileKind(name);
  if (kind === "yaml") return "YAML";
  if (kind === "py") return "Python";
  if (kind === "json") return "JSON";
  if (kind === "md") return "Markdown";
  if (kind === "html") return "HTML";
  if (kind === "sql" || /\.sql$/i.test(name)) return "SQL";
  if (kind === "image") return "Image";
  if (kind === "csv") return "CSV";
  if (kind === "pdf") return "PDF";
  return "Text";
}

function mdInline(text) {
  const parts = String(text).split(/(`[^`\n]+`)/g).filter((part) => part !== "");
  if (parts.length === 1 && !(parts[0].startsWith("`") && parts[0].endsWith("`"))) return text;
  return parts.map((part, index) => (
    part.startsWith("`") && part.endsWith("`") && part.length > 2
      ? <code key={index}>{part.slice(1, -1)}</code>
      : <span key={index}>{part}</span>
  ));
}

function MarkdownView({ text }) {
  const blocks = [];
  let list = null;
  let code = null;
  const flushList = () => {
    if (!list) return;
    blocks.push(<ul key={`ul-${blocks.length}`}>{list.map((item, index) => <li key={index}>{mdInline(item)}</li>)}</ul>);
    list = null;
  };
  String(text || "").split("\n").forEach((line) => {
    if (line.startsWith("```")) {
      flushList();
      if (code) {
        blocks.push(<pre key={`pre-${blocks.length}`}><code>{code.join("\n")}</code></pre>);
        code = null;
      } else code = [];
      return;
    }
    if (code) {
      code.push(line);
      return;
    }
    if (line.startsWith("- ")) {
      list = list || [];
      list.push(line.slice(2));
      return;
    }
    flushList();
    if (line.startsWith("# ")) blocks.push(<h1 key={`h-${blocks.length}`}>{mdInline(line.slice(2))}</h1>);
    else if (line.startsWith("## ")) blocks.push(<h2 key={`h-${blocks.length}`}>{mdInline(line.slice(3))}</h2>);
    else if (line.startsWith("### ")) blocks.push(<h3 key={`h-${blocks.length}`}>{mdInline(line.slice(4))}</h3>);
    else if (line.trim()) blocks.push(<p key={`p-${blocks.length}`}>{mdInline(line)}</p>);
  });
  flushList();
  if (code) blocks.push(<pre key="pre-end"><code>{code.join("\n")}</code></pre>);
  return <article className="md-preview">{blocks}</article>;
}

function FileStage({ kind, path, content }) {
  const text = String(content || "");
  if (kind === "image") {
    const src = text.startsWith("data:image/") ? text : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    return (
      <div className="file-stage file-image-wrap">
        <img className="file-image" alt={path || "Image"} src={src} />
      </div>
    );
  }
  if (kind === "html") return <iframe className="file-frame" title={path || "Page"} sandbox="" srcDoc={text} />;
  if (kind === "pdf" && text.startsWith("data:")) return <iframe className="file-frame" title={path || "PDF"} src={text} />;
  if (kind === "video" && text.startsWith("data:")) return <div className="file-stage"><video className="file-media" controls src={text} /></div>;
  if (kind === "audio" && text.startsWith("data:")) return <div className="file-stage"><audio className="file-media" controls src={text} /></div>;
  if (kind === "csv") {
    const rows = text.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split(","));
    return (
      <div className="file-stage">
        <table className="csv-table">
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>{row.map((cell, cellIndex) => (index === 0 ? <th key={cellIndex}>{cell}</th> : <td key={cellIndex}>{cell}</td>))}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (kind === "markdown") return <MarkdownView text={text} />;
  return <p className="file-note">This file has no preview. Open it as source when the contents are text.</p>;
}

function LiveResult({ preview, content, copy }) {
  if (!preview?.path) return null;
  const name = preview.path.split("/").pop();
  return (
    <section className="live-result" data-ok={preview.ok === false ? "false" : "true"} aria-label={copy.liveResult || "Result preview"}>
      <header>
        <strong>{copy.liveResult || "Result preview"}</strong>
        <span>{name}</span>
        {preview.pending ? <em>{copy.liveUpdating || "Updating from the editor"}</em> : null}
      </header>
      {preview.local && preview.kind === "markdown" ? <MarkdownView text={content} /> : null}
      {preview.local && preview.kind === "html" ? <iframe className="file-frame" title={preview.path} sandbox="" srcDoc={content} /> : null}
      {preview.local && (preview.kind === "csv" || preview.kind === "image") ? <FileStage kind={preview.kind} path={preview.path} content={content} /> : null}
      {!preview.local ? <pre className="expect-code">{preview.output || (preview.pending ? "" : (copy.liveEmpty || "This code produced no output"))}</pre> : null}
    </section>
  );
}

function parentOf(path) {
  if (!path || !path.includes("/")) return "";
  return path.split("/").slice(0, -1).join("/");
}

function listEntries(parent, files, folders) {
  const prefix = parent ? `${parent}/` : "";
  const dirs = new Set();
  const names = [];
  const take = (path, isDir) => {
    if (!path || path === "数据源" || path.startsWith("数据源/")) return;
    const rest = parent ? (path.startsWith(prefix) ? path.slice(prefix.length) : "") : path;
    if (!rest) return;
    const name = rest.split("/")[0];
    if (rest.includes("/") || isDir) dirs.add(name);
    else names.push(name);
  };
  Object.keys(files).forEach((path) => take(path, false));
  folders.forEach((path) => take(path, true));
  const order = ["scripts", "references", "assets", "tests", "sub-skill-a", "SKILL.md", "skill.yaml", "requirements.txt", "__init__.py", "main.py", "utils.py", "overview.md", "example.json", "test_main.py", "run.py"];
  const rank = (name) => {
    const index = order.indexOf(name);
    return index === -1 ? 50 : index;
  };
  const sort = (a, b) => rank(a) - rank(b) || a.localeCompare(b);
  return { dirs: [...dirs].sort(sort), files: names.sort(sort) };
}

function seedRows(source) {
  const greens = ['greeting = f"Hello', 'message = f"{greeting}', "output = {"];
  return String(source).replace(/\n$/, "").split("\n").map((text) => ({
    kind: greens.some((bit) => text.includes(bit)) ? "add" : "same",
    text,
  }));
}

function SkillTree({ files, folders, active, selectedDir, openMap, prompt, dropTarget, query = "", onToggle, onOpen, onSelectDir, onMenu, onPromptChange, onPromptCommit, onPromptCancel, onDropPath, setDropTarget }) {
  useEffect(() => {
    document.querySelector(".sample-tree .is-active")?.scrollIntoView({ block: "nearest" });
  }, [active, selectedDir]);
  const allowDrop = (event, path) => {
    event.preventDefault();
    setDropTarget(path);
  };
  const dropOn = (event, path) => {
    event.preventDefault();
    onDropPath(event.dataTransfer.getData("text/plain"), path);
    setDropTarget("");
  };
  const nameForm = (label, padding) => (
    <form
      className="tree-inline"
      style={padding != null ? { paddingLeft: padding } : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (!String(prompt.value || "").trim()) onPromptCancel();
        else onPromptCommit();
      }}
    >
      <input
        autoFocus
        aria-label={label}
        placeholder="Name"
        value={prompt.value}
        onChange={(event) => onPromptChange(event.target.value)}
        onBlur={(event) => {
          if (event.currentTarget.parentElement?.contains(event.relatedTarget)) return;
          onPromptCancel();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onPromptCancel();
          }
        }}
      />
      <button type="button" className="tree-inline-x" aria-label="Cancel" onMouseDown={(event) => event.preventDefault()} onClick={onPromptCancel}>×</button>
    </form>
  );
  const promptRow = (parent) => (
    prompt && prompt.mode !== "rename" && prompt.parent === parent
      ? nameForm(prompt.mode === "folder" ? "New folder name" : "New file name")
      : null
  );
  const shown = (parent, name, isDir) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const path = parent ? `${parent}/${name}` : name;
    if (name.toLowerCase().includes(q)) return true;
    if (!isDir) return false;
    return Object.keys(files).some((item) => item.startsWith(`${path}/`) && item.toLowerCase().includes(q)) || folders.some((item) => item.startsWith(`${path}/`) && item.split("/").pop().toLowerCase().includes(q));
  };
  const branch = (parent, depth) => {
    if (parent !== "" && !openMap[parent] && !query.trim()) return null;
    const { dirs, files: fileNames } = listEntries(parent, files, folders);
    const leadNames = new Set(["SKILL.md", "skill.yaml", "requirements.txt"]);
    const fileButton = (name) => {
      const path = parent ? `${parent}/${name}` : name;
      const renaming = prompt?.mode === "rename" && prompt.path === path;
      if (renaming) return <div key={path}>{nameForm("Rename", 28 + depth * 14)}</div>;
      return (
        <button
          key={path}
          type="button"
          className={`tree-file${path === active ? " is-active" : ""}`}
          style={{ paddingLeft: 28 + depth * 14 }}
          data-path={path}
          draggable
          onDragStart={(event) => event.dataTransfer.setData("text/plain", path)}
          onDragOver={(event) => allowDrop(event, parent)}
          onDrop={(event) => dropOn(event, parent)}
          onClick={() => onOpen(path)}
          onDoubleClick={() => onOpen(path)}
          onContextMenu={(event) => onMenu(event, path, "file")}
        >
          <Glyph kind={fileKind(name)} />
          <span>{name}</span>
        </button>
      );
    };
    const lead = fileNames.filter((name) => leadNames.has(name) && shown(parent, name, false));
    const rest = fileNames.filter((name) => !leadNames.has(name) && shown(parent, name, false));
    return (
      <div>
        {lead.map(fileButton)}
        {dirs.filter((name) => shown(parent, name, true)).map((name) => {
          const path = parent ? `${parent}/${name}` : name;
          const open = Boolean(openMap[path]) || Boolean(query.trim());
          const renaming = prompt?.mode === "rename" && prompt.path === path;
          return (
            <div key={path}>
              {renaming ? nameForm("Rename", 8 + depth * 14) : (
                <button
                  type="button"
                  className={`tree-dir${depth === 0 ? " is-project" : ""}${selectedDir === path ? " is-active" : ""}${dropTarget === path ? " is-drop" : ""}`}
                  style={{ paddingLeft: 8 + depth * 14 }}
                  aria-expanded={open}
                  data-path={path}
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", path)}
                  onDragOver={(event) => allowDrop(event, path)}
                  onDrop={(event) => dropOn(event, path)}
                  onClick={() => { onSelectDir(path); onToggle(path); }}
                  onContextMenu={(event) => onMenu(event, path, "dir")}
                >
                  <Chevron open={open} />
                  <Glyph kind="folder" />
                  <span>{name}</span>
                </button>
              )}
              {open ? branch(path, depth + 1) : null}
            </div>
          );
        })}
        {promptRow(parent)}
        {rest.map(fileButton)}
      </div>
    );
  };
  return (
    <div className="sample-tree" role="tree">
      {branch("", 0)}
    </div>
  );
}

function ResultTable({ table }) {
  return (
    <div className="sql-result">
      <p className="sql-caption">{table.caption}</p>
      <table className="sql-table">
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.length ? (
            table.rows.map((row, index) => (
              <tr key={`${table.caption}-${index}`}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{cell}</td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={table.columns.length || 1}>0 rows</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const initialPreview = {
  ...starterPreview(Object.keys(STARTER_FILES)),
  python: detectPythonDeps(STARTER_FILES),
  planFiles: [],
  planPending: false,
};

export default function App() {
  const [boot] = useState(() => readWorkspace());
  const opened = boot?.tabs?.length && !boot.tabs.every((path) => SAMPLE_TABS.includes(path)) ? boot : null;
  const [files, setFiles] = useState(() => ensureMedia(boot?.files || SAMPLE_FILES));
  const [active, setActive] = useState(opened?.active || "");
  const [tabs, setTabs] = useState(opened?.tabs || []);
  const [sampleChrome, setSampleChrome] = useState(true);
  const [splitPath, setSplitPath] = useState("");
  const [treeMark, setTreeMark] = useState(opened?.active || "");
  const [model, setModel] = useState("grok-4.7");
  const [modes, setModes] = useState(defaultModes);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "system",
      text: "Opened the skill-studio example. The explorer lists the skill files. Describe a skill to create one, then keep revising on the next turn.",
    },
  ]);
  const [preview, setPreview] = useState(initialPreview);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [progress, setProgress] = useState([]);
  const [editing, setEditing] = useState(() => textFileEditable(opened?.active || "", opened ? boot?.files?.[opened.active] : ""));
  const [newPath, setNewPath] = useState("");
  const [projectName, setProjectName] = useState("my-skill");
  const [projectId, setProjectId] = useState("starter");
  const [projects, setProjects] = useState([{ id: "starter", name: "my-skill" }]);
  const [newProjectName, setNewProjectName] = useState("");
  const [origin, setOrigin] = useState("starter");
  const [meta, setMeta] = useState(starterMeta());
  const [pendingPlan, setPendingPlan] = useState(null);
  const [run, setRun] = useState(null);
  const [repoInput, setRepoInput] = useState("octocat/Hello-World");
  const [token, setToken] = useState("");
  const [github, setGithub] = useState(null);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitBranch, setGitBranch] = useState("");
  const [dialect, setDialect] = useState("postgres");
  const [dbHost, setDbHost] = useState("");
  const [dbPort, setDbPort] = useState("");
  const [dbName, setDbName] = useState("");
  const [dbUser, setDbUser] = useState("");
  const [dbPassword, setDbPassword] = useState("");
  const [dbUrl, setDbUrl] = useState("");
  const [dbFile, setDbFile] = useState("");
  const [dbMessage, setDbMessage] = useState("");
  const [dbOk, setDbOk] = useState(false);
  const [vectorStore, setVectorStore] = useState("");
  const [vectorFields, setVectorFields] = useState({ url: "", host: "", port: "", key: "", collection: "", index: "" });
  const [vectorMessage, setVectorMessage] = useState("");
  const [vectorOk, setVectorOk] = useState(false);
  const [log, setLog] = useState([]);
  const [problems, setProblems] = useState([]);
  const [logMark, setLogMark] = useState("");
  const [charts, setCharts] = useState(null);
  const [chart, setChart] = useState("flow");
  const [chartZoom, setChartZoom] = useState(1);
  const [rightTab, setRightTab] = useState("process");
  const [tracePrompt, setTracePrompt] = useState("");
  const [traceEvents, setTraceEvents] = useState([]);
  const [traceOpen, setTraceOpen] = useState(false);
  const [commandPolicy, setCommandPolicy] = useState(readCommandPolicy);
  const [allowlist, setAllowlist] = useState(readAllowlist);
  const [commandGate, setCommandGate] = useState(null);
  const commandWait = useRef(null);
  const [focusMode, setFocusMode] = useState(false);
  const [iconPanel, setIconPanel] = useState("");
  const [menu, setMenu] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [renamePath, setRenamePath] = useState("");
  const [processStatus, setProcessStatus] = useState("idle");
  const [everRan, setEverRan] = useState(false);
  const [lastRunAt, setLastRunAt] = useState("");
  const [liveStep, setLiveStep] = useState("");
  const [liveReady, setLiveReady] = useState(false);
  const [livePreview, setLivePreview] = useState(null);
  const [flowIndex, setFlowIndex] = useState(0);
  const [flowError, setFlowError] = useState(false);
  const [flowDetail, setFlowDetail] = useState(null);
  const [outputChange, setOutputChange] = useState(0);
  const [runOutput, setRunOutput] = useState(null);
  const [inlineRows, setInlineRows] = useState({});
  const [fileQuery, setFileQuery] = useState("");
  const [bookmarks, setBookmarks] = useState(readStoredBookmarks);
  const [commitMessage, setCommitMessage] = useState("");
  const [projectOpen, setProjectOpen] = useState(false);
  const [rail, setRail] = useState("files");
  const [noteTab, setNoteTab] = useState("outline");
  const [dirty, setDirty] = useState({});
  const [studioBill, setStudioBill] = useState("monthly");
  const [studioCatalog, setStudioCatalog] = useState(null);
  const [studioAccess, setStudioAccess] = useState(null);
  const [auditRows, setAuditRows] = useState([]);
  const [studioPay, setStudioPay] = useState("");
  const [studioAuthRevision, setStudioAuthRevision] = useState(0);
  const [lang, setLang] = useState(() => {
    try {
      const saved = globalThis.localStorage?.getItem("skill-studio-lang") || "";
      return LANGUAGES.some((item) => item.id === saved) ? saved : "en";
    } catch {
      return "en";
    }
  });
  const [barMenu, setBarMenu] = useState("");
  const [accountMenu, setAccountMenu] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginToken, setLoginToken] = useState("");
  const [loginStep, setLoginStep] = useState("email");
  const [loginExists, setLoginExists] = useState(true);
  const [loginActivation, setLoginActivation] = useState("");
  const [loginWidgetKey, setLoginWidgetKey] = useState(0);
  const [loginVerify, setLoginVerify] = useState("loading");
  const loginWidget = useRef(null);
  const [dialog, setDialog] = useState("");
  const [welcome, setWelcome] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [theme, setTheme] = useState(() => {
    try {
      return globalThis.localStorage?.getItem("skill-studio-theme") === "white" ? "white" : "dark";
    } catch {
      return "dark";
    }
  });
  const [showExplorer, setShowExplorer] = useState(true);
  const [showSide, setShowSide] = useState(true);
  const [findOpen, setFindOpen] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [palette, setPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const [problemsBox, setProblemsBox] = useState(null);
  const [encoding, setEncoding] = useState(() => ["UTF-8", "UTF-16", "Latin-1"].includes(readStoredFormat().encoding) ? readStoredFormat().encoding : "UTF-8");
  const [indentLabel, setIndentLabel] = useState(() => ["Spaces: 2", "Spaces: 4", "Tabs"].includes(readStoredFormat().indent) ? readStoredFormat().indent : "Spaces: 2");
  const [eol, setEol] = useState(() => ["LF", "CRLF"].includes(readStoredFormat().eol) ? readStoredFormat().eol : "LF");
  const [statusMenu, setStatusMenu] = useState("");
  const [statusMenuBox, setStatusMenuBox] = useState(null);
  const [projectForm, setProjectForm] = useState({ name: "", path: "", template: "skill", location: "" });
  const [pickingFolder, setPickingFolder] = useState(false);
  const [folderBrowse, setFolderBrowse] = useState(null);
  useEffect(() => { if (!dialog) setFolderBrowse(null); }, [dialog]);
  const [gitForm, setGitForm] = useState({ repo: "", branch: "main", path: "" });
  const [condaVersion, setCondaVersion] = useState("3.11.5");
  const [condaPackages, setCondaPackages] = useState(["pyyaml"]);
  const [condaError, setCondaError] = useState("");
  const [condaProgress, setCondaProgress] = useState("");
  const [condaRemoveId, setCondaRemoveId] = useState("");
  const t = { ...(UI_COPY[lang] || UI_COPY.en), ...(LANG_UI[lang] || LANG_UI.en) };
  const [pyBoot] = useState(() => readPythons());
  const [pythonId, setPythonId] = useState(pyBoot?.envs?.some((item) => item.id === pyBoot.current) ? pyBoot.current : "myenv");
  const [condaBin, setCondaBin] = useState("");
  const [pythons, setPythons] = useState(pyBoot?.envs || PYTHON_ENVS);
  const [condaName, setCondaName] = useState("");
  const [recentProjects, setRecentProjects] = useState(boot?.recent?.length ? boot.recent : ["my-skill"]);
  const [diskRoot, setDiskRoot] = useState("");
  const [diskPath, setDiskPath] = useState("");
  const diskRootRef = useRef("");
  const previewRootRef = useRef("");
  const liveSeqRef = useRef(0);
  const localFolderRef = useRef(null);
  const [pythonOpen, setPythonOpen] = useState(false);
  const [folders, setFolders] = useState(boot?.folders?.length ? boot.folders : SAMPLE_FOLDERS);
  const [treeOpen, setTreeOpen] = useState(boot?.treeOpen && Object.keys(boot.treeOpen).length ? boot.treeOpen : SAMPLE_OPEN);
  useEffect(() => {
    try { globalThis.localStorage?.setItem("skill-studio-bookmarks", JSON.stringify(bookmarks)); } catch { /* keep the in-memory bookmarks */ }
  }, [bookmarks]);
  useEffect(() => {
    try { globalThis.localStorage?.setItem("skill-studio-format", JSON.stringify({ indent: indentLabel, eol, encoding })); } catch { /* keep the in-memory format */ }
  }, [indentLabel, eol, encoding]);
  useEffect(() => {
    const item = LANGUAGES.find((entry) => entry.id === lang) || LANGUAGES[0];
    document.documentElement.lang = item.html;
    try { globalThis.localStorage?.setItem("skill-studio-lang", lang); } catch { /* keep the in-memory language */ }
  }, [lang]);
  useEffect(() => {
    document.documentElement.dataset.studioTheme = theme;
    try { globalThis.localStorage?.setItem("skill-studio-theme", theme); } catch { /* keep the in-memory theme */ }
  }, [theme]);
  useEffect(() => {
    try {
      const openTabs = tabs.filter((path) => Object.prototype.hasOwnProperty.call(files, path));
      const storedFiles = {};
      Object.entries(files).forEach(([path, text]) => {
        if (typeof text === "string" && text.startsWith("data:") && text.length > 120000) return;
        storedFiles[path] = text;
      });
      globalThis.localStorage?.setItem(WORKSPACE_KEY, JSON.stringify({
        files: storedFiles,
        folders,
        tabs: openTabs,
        active: Object.prototype.hasOwnProperty.call(files, active) ? active : openTabs[0] || "",
        treeOpen,
        recent: recentProjects,
      }));
    } catch {
      /* the browser refused the saved workspace */
    }
  }, [files, folders, tabs, active, treeOpen, recentProjects]);
  useEffect(() => {
    try {
      const custom = pythons.filter((item) => !PYTHON_ENVS.some((base) => base.id === item.id));
      globalThis.localStorage?.setItem(PY_KEY, JSON.stringify({ current: pythonId, envs: custom }));
    } catch {
      /* the browser refused the saved environments */
    }
  }, [pythons, pythonId]);
  useEffect(() => {
    let cancel = false;
    hostCall("/api/conda", { action: "list" }).then((result) => {
      if (cancel || !result.ok || !result.envs?.length) return;
      setCondaBin(result.conda || "");
      setPythons((list) => [...result.envs, ...list.filter((item) => item.kind !== "conda")]);
      setPythonId((current) => (result.envs.some((item) => item.id === current) ? current : (result.envs.find((item) => item.name === "base")?.id || result.envs[0].id)));
      setStatus(`Loaded ${result.envs.length} conda environments`);
    });
    return () => { cancel = true; };
  }, []);
  const [treeKind, setTreeKind] = useState("file");
  const [treePrompt, setTreePrompt] = useState(null);
  const [dropTarget, setDropTarget] = useState("");
  const [terminals, setTerminals] = useState([]);
  const [termOpen, setTermOpen] = useState(true);
  const [bottomFold, setBottomFold] = useState(true);
  const [bottomTab, setBottomTab] = useState("output");
  const [debugAt, setDebugAt] = useState(null);
  const debugRef = useRef("");
  const extensionHostRef = useRef(null);
  const jsDebugRef = useRef(null);
  const sqlDebugRef = useRef(null);
  const htmlDebugRef = useRef(null);
  const htmlHostRef = useRef(null);
  const dataDebugRef = useRef(null);
  const pluginFrameRef = useRef(null);
  const pluginSurfaceRef = useRef(null);
  const [htmlStage, setHtmlStage] = useState(0);
  const [pluginDocument, setPluginDocument] = useState(null);
  const [pluginSurface, setPluginSurface] = useState(null);
  pluginSurfaceRef.current = pluginSurface;
  const marketCodeRef = useRef(new Map());
  const marketFrameRef = useRef(new Map());
  const marketReadyRef = useRef(false);
  const pickedFilesRef = useRef(null);
  const [extQuery, setExtQuery] = useState("");
  const [marketHits, setMarketHits] = useState([]);
  const [marketBusy, setMarketBusy] = useState(false);
  const [installingId, setInstallingId] = useState("");
  const [editorViews, setEditorViews] = useState(null);
  const [diskViews, setDiskViews] = useState(null);
  const [diskExtensions, setDiskExtensions] = useState(null);
  const [hostExtensions, setHostExtensions] = useState(null);
  const [hostEditors, setHostEditors] = useState([]);
  const hostCatalogRef = useRef(false);
  const [hiddenLocalExt, setHiddenLocalExt] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("skill-studio-local-ext") || "[]");
      return new Set(Array.isArray(saved) ? saved.map((item) => String(item)) : []);
    } catch {
      return new Set();
    }
  });
  const [watches, setWatches] = useState([]);
  const [watchDraft, setWatchDraft] = useState("");
  const [taskNote, setTaskNote] = useState("");
  const [taskProblems, setTaskProblems] = useState([]);
  const [lspProblems, setLspProblems] = useState([]);
  const [lspCovered, setLspCovered] = useState([]);
  const [lspHover, setLspHover] = useState(null);
  const [lspEngine, setLspEngine] = useState("");
  const [watchLive, setWatchLive] = useState({});
  const [localLangs, setLocalLangs] = useState([]);
  const [pageView, setPageView] = useState(null);
  const [sshHost, setSshHost] = useState("");
  const [remoteFiles, setRemoteFiles] = useState([]);
  const [localRun, setLocalRun] = useState(null);
  const [stackHold, setStackHold] = useState("");
  const [hoverTip, setHoverTip] = useState(null);
  const localSandboxRef = useRef(null);
  const [breaks, setBreaks] = useState({});
  const [breakWhen, setBreakWhen] = useState({});
  const [extraCarets, setExtraCarets] = useState([]);
  const [caretMarks, setCaretMarks] = useState([]);
  const [breakAsk, setBreakAsk] = useState(null);
  const [suggest, setSuggest] = useState([]);
  const [completeBox, setCompleteBox] = useState(null);
  const [completeIndex, setCompleteIndex] = useState(0);
  const [completePrefix, setCompletePrefix] = useState("");
  const [completeSign, setCompleteSign] = useState("");
  const [completeFrom, setCompleteFrom] = useState("");
  const completeSeq = useRef(0);
  const completeTimer = useRef(0);
  const [refs, setRefs] = useState([]);
  const [renameAsk, setRenameAsk] = useState(null);
  const [gitView, setGitView] = useState({ status: "", diff: "", branch: "", log: "", graph: "" });
  const [scmPath, setScmPath] = useState("");
  const [gitRemoteUrl, setGitRemoteUrl] = useState("");
  const [workspaceRoot, setWorkspaceRoot] = useState("");
  const [localCommits, setLocalCommits] = useState([]);
  const [extensions, setExtensions] = useState(() => {
    try {
      return loadExtensionState(pluginCatalog, localStorage.getItem("skill-studio-extensions"));
    } catch {
      return loadExtensionState(pluginCatalog, "[]");
    }
  });
  useEffect(() => {
    localStorage.setItem("skill-studio-extensions", JSON.stringify(extensions.filter((item) => !item.market).map((item) => ({ id: item.id, on: Boolean(item.on), installed: item.installed !== false }))));
    if (!marketReadyRef.current) return;
    localStorage.setItem("skill-studio-market", JSON.stringify(extensions.filter((item) => item.market).map((item) => ({
      id: item.id,
      on: Boolean(item.on),
      installed: item.installed !== false,
      namespace: item.namespace,
      name: item.extensionName,
    }))));
  }, [extensions]);
  useEffect(() => {
    let saved = [];
    try {
      saved = JSON.parse(localStorage.getItem("skill-studio-market") || "[]");
    } catch {
      saved = [];
    }
    marketReadyRef.current = true;
    if (!Array.isArray(saved) || !saved.length) return undefined;
    let cancel = false;
    (async () => {
      for (const item of saved.filter((entry) => entry?.installed !== false && entry.namespace && entry.name).slice(0, 8)) {
        try {
          const loaded = await installFromOpenVsx(item.namespace, item.name);
          if (cancel || !loaded.plugin) continue;
          loaded.plugin.on = item.on !== false;
          marketCodeRef.current.set(loaded.plugin.id, loaded.entryCode || "");
          setExtensions((list) => (list.some((entry) => entry.id === loaded.plugin.id) ? list : [...list, loaded.plugin]));
        } catch {
          /* the market entry stays unavailable until the next search */
        }
      }
    })();
    return () => { cancel = true; };
  }, []);
  useEffect(() => {
    const host = extensionHostRef.current;
    if (!host) return undefined;
    let cancel = false;
    extensions.forEach((item) => {
      if (!item.market) return;
      if (item.installed === false || item.on === false) {
        marketFrameRef.current.get(item.id)?.stop();
        marketFrameRef.current.delete(item.id);
        host.deactivate(item.id);
        return;
      }
      host.activate(item.id);
      const code = marketCodeRef.current.get(item.id);
      if (!code || marketFrameRef.current.has(item.id)) return;
      const session = startExtensionSandbox(code, {
        onRegister: (kind, info) => host.adopt(kind, info),
        onNotice: (message) => { if (!cancel && message) setStatus(message); },
      });
      marketFrameRef.current.set(item.id, session);
      session.done.then((result) => { if (!cancel && result.message) setStatus(result.message); });
    });
    return () => { cancel = true; };
  }, [extensions]);
  useEffect(() => {
    let cancel = false;
    const onMessage = (event) => {
      const data = event.data || {};
      if (data.type === "skill-studio-embed-result") {
        const viewId = String(data.id || "");
        if (data.released) {
          if (data.ok) {
            setPageView((current) => current?.id === viewId ? null : current);
            setPluginSurface((current) => current?.id === viewId ? null : current);
            setStatus(lang === "zh" || lang === "zh-Hant" ? "插件界面已回到原来的位置。" : "The plugin view is back in its original place.");
          } else {
            setStatus(String(data.message || "") || (lang === "zh" || lang === "zh-Hant" ? "没有把插件界面放回去。" : "The plugin view could not be restored."));
          }
          return;
        }
        if (!data.ok) {
          setPageView((current) => current?.id === viewId ? null : current);
          setStatus(String(data.message || "") || (lang === "zh" || lang === "zh-Hant" ? "没有把这个插件界面嵌进来。" : "That plugin view could not be embedded."));
          return;
        }
        setStatus(lang === "zh" || lang === "zh-Hant" ? "插件界面已替换文本编辑区。" : "The plugin view replaced the text editor.");
        return;
      }
      if (data.type === "skill-studio-install-result") {
        setInstallingId("");
        const installedId = String(data.id || "");
        setStatus(data.ok
          ? (lang === "zh" || lang === "zh-Hant" ? `VS Code 已安装并启用 ${installedId}。可以打开它的视图，或运行它声明的命令。` : `VS Code installed and enabled ${installedId}. Open its view or run one of its commands.`)
          : (String(data.message || "") || (lang === "zh" || lang === "zh-Hant" ? "VS Code 没有安装这个插件。" : "VS Code did not install that plugin.")));
        return;
      }
      if (data.type === "skill-studio-plugin-view") {
        const nodes = [];
        for (const item of Array.isArray(data.nodes) ? data.nodes.slice(0, 80) : []) {
          const label = String(item?.label || "").replace(/\s+/g, " ").trim().slice(0, 180);
          if (!label) continue;
          const command = /^[\w./:-]{1,160}$/.test(String(item?.command || "")) ? String(item.command) : "";
          const file = String(item?.path || "");
          const safePath = file && !file.includes("..") && !file.includes("\0") && file.length <= 240 ? file : "";
          nodes.push({
            label,
            command,
            path: safePath,
            line: Math.max(0, Number(item?.line) || 0),
            depth: Math.min(6, Math.max(0, Number(item?.depth) || 0)),
          });
        }
        const html = typeof data.html === "string" && !/<script|javascript:|\son[a-z]+\s*=/i.test(data.html) ? data.html.slice(0, 20000) : "";
        const page = hostedPluginPage(data.page);
        setPluginSurface({
          id: String(data.id || "").slice(0, 120),
          name: String(data.name || "").slice(0, 80),
          extensionName: String(data.extensionName || "").slice(0, 80),
          kind: data.kind === "webview" ? "webview" : "tree",
          nodes,
          html,
          page,
        });
        setStatus(lang === "zh" || lang === "zh-Hant" ? "插件界面已显示在编辑区。" : "The plugin view is shown in the editor.");
        return;
      }
      if (data.type === "skill-studio-plugin-document") {
        const text = String(data.text || "").slice(0, 200000);
        if (!text) return;
        setPluginDocument({
          title: String(data.title || "plugin").slice(0, 120),
          language: String(data.language || "").slice(0, 40),
          text,
        });
        setStatus(lang === "zh" || lang === "zh-Hant" ? "插件打开的文档已替换文本编辑区。" : "The document opened by the plugin replaced the text editor.");
        return;
      }
      if (data.type === "skill-studio-catalog") {
        hostCatalogRef.current = true;
        if (Array.isArray(data.views)) setEditorViews(mergeEditorViews(data.views));
        const found = [];
        const seen = new Set();
        for (const item of Array.isArray(data.extensions) ? data.extensions : []) {
          const id = String(item?.id || "");
          if (!/^[\w.-]{1,80}$/.test(id) || id.startsWith("vscode.") || seen.has(id)) continue;
          seen.add(id);
          const commands = [];
          for (const command of Array.isArray(item?.commands) ? item.commands : []) {
            const commandId = String(command?.id || "");
            if (!/^[\w./:-]{1,160}$/.test(commandId) || commandId.includes("..")) continue;
            commands.push({ id: commandId, title: String(command?.title || commandId).slice(0, 40) });
            if (commands.length >= 4) break;
          }
          found.push({
            id,
            name: String(item?.name || id).slice(0, 80),
            version: String(item?.version || "").slice(0, 20),
            detail: String(item?.detail || "").slice(0, 120),
            commands,
            enabled: item?.enabled !== false,
            icon: /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(String(item?.icon || "")) && String(item.icon).length <= 500000 ? String(item.icon) : "",
          });
          if (found.length >= 400) break;
        }
        setHostExtensions(found);
        const languages = [];
        for (const item of Array.isArray(data.languages) ? data.languages : []) {
          const suffixes = (Array.isArray(item?.extensions) ? item.extensions : []).map((entry) => String(entry || "")).filter((entry) => /^\.[A-Za-z0-9]+$/.test(entry));
          const id = String(item?.id || "").slice(0, 40);
          if (!id || !suffixes.length || languages.length >= 48) continue;
          languages.push({ owner: String(item?.owner || "").slice(0, 80), id, extensions: suffixes.slice(0, 6) });
        }
        if (languages.length) setLocalLangs(languages);
        const editors = [];
        for (const item of Array.isArray(data.editors) ? data.editors : []) {
          const patterns = (Array.isArray(item?.patterns) ? item.patterns : []).map((entry) => String(entry || "")).filter((pattern) => pattern && pattern.length <= 80 && !pattern.includes(".."));
          if (!patterns.length || editors.length >= 24) continue;
          editors.push({
            extensionId: String(item.extensionId || "").slice(0, 80),
            extensionName: String(item.extensionName || "").slice(0, 80),
            name: String(item.name || item.extensionName || "").slice(0, 80),
            patterns: patterns.slice(0, 4),
          });
        }
        setHostEditors(editors);
        return;
      }
      if (data.type !== "skill-studio-views" || !Array.isArray(data.views)) return;
      setEditorViews(mergeEditorViews(data.views));
    };
    const onPluginReply = (event) => {
      const data = event.data || {};
      if (data.type !== "skill-studio-plugin-reply") return;
      const frame = pluginFrameRef.current;
      const currentId = pluginSurfaceRef.current?.id || "";
      if (!frame || String(data.id || "") !== currentId) return;
      const message = clonePluginMessage(data.message);
      if (message === undefined) return;
      frame.contentWindow?.postMessage(message, "*");
    };
    const onPluginMessage = (event) => {
      const frame = pluginFrameRef.current;
      if (!frame || event.source !== frame.contentWindow || window.parent === window) return;
      const data = event.data || {};
      if (data.source !== "skill-studio-plugin") return;
      if (data.message && data.message.messageType === "skill-studio-page-error") return;
      const id = pluginSurfaceRef.current?.id || "";
      if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/.test(id)) return;
      const message = clonePluginMessage(data.message);
      if (message === undefined) return;
      window.parent.postMessage({ type: "skill-studio-plugin-message", id, message }, "*");
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("message", onPluginReply);
    window.addEventListener("message", onPluginMessage);
    if (window.parent !== window) window.parent.postMessage({ type: "skill-studio-views-ready" }, "*");
    const script = [
      "import json, os, re",
      "pat = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._:-]{0,60}$')",
      "def plain(value, table):",
      " text = str(value or '')",
      " if len(text) > 2 and text[:1] == '%' and text[-1:] == '%':",
      "  key = text[1:-1]",
      "  found = table.get(key) if isinstance(table, dict) else ''",
      "  text = str(found or key.split('.')[-1])",
      " return text",
      "homes = [os.path.expanduser('~/.cursor/extensions'),",
      " os.path.expanduser('~/.vscode/extensions')]",
      "out, seen, exts, seen_ext = [], set(), [], set()",
      "langs, entries = [], []",
      "for root in homes:",
      " if not os.path.isdir(root):",
      "  continue",
      " try:",
      "  names = sorted(os.listdir(root))",
      " except OSError:",
      "  continue",
      " for name in names:",
      "  if name.startswith('.'):",
      "   continue",
      "  path = os.path.join(root, name, 'package.json')",
      "  if not os.path.isfile(path):",
      "   continue",
      "  nls = {}",
      "  nls_path = os.path.join(root, name, 'package.nls.json')",
      "  if os.path.isfile(nls_path):",
      "   try:",
      "    loaded = json.load(open(nls_path, encoding='utf-8'))",
      "    if isinstance(loaded, dict):",
      "     nls = loaded",
      "   except Exception:",
      "    nls = {}",
      "  try:",
      "   pack = json.load(open(path, encoding='utf-8'))",
      "  except Exception:",
      "   continue",
      "  if not isinstance(pack, dict):",
      "   continue",
      "  publisher = str(pack.get('publisher') or '')",
      "  ext = str(pack.get('name') or '')",
      "  ext_id = (publisher + '.' + ext) if publisher else ext",
      "  if ext_id.startswith('vscode.'):",
      "   continue",
      "  contrib = pack.get('contributes') or {}",
      "  if not isinstance(contrib, dict):",
      "   continue",
      "  views = contrib.get('views') or {}",
      "  if not isinstance(views, dict):",
      "   views = {}",
      "  containers = contrib.get('viewsContainers') or {}",
      "  if not isinstance(containers, dict):",
      "   containers = {}",
      "  titles = {}",
      "  places = ('activitybar', 'panel', 'secondarySidebar')",
      "  for place in places:",
      "   items = containers.get(place) or []",
      "   if not isinstance(items, list):",
      "    continue",
      "   for container in items:",
      "    if not isinstance(container, dict):",
      "     continue",
      "    if not container.get('id'):",
      "     continue",
      "    cid = str(container['id'])[:60]",
      "    titles[cid] = plain(container.get('title') or cid, nls)[:60]",
      "  label = plain(pack.get('displayName') or ext_id, nls)",
      "  if label.startswith('%') or label == 'displayName':",
      "   label = ext_id",
      "  if ext_id not in seen_ext and len(exts) < 40:",
      "   seen_ext.add(ext_id)",
      "   ver = str(pack.get('version') or '-')[:20]",
      "   detail = plain(pack.get('description') or '-', nls)",
      "   exts.append((ext_id, label, ver, detail))",
      "   entry = str(pack.get('browser') or '')",
      "   if not entry.endswith('.js'):",
      "    entry = str(pack.get('main') or '')",
      "   if (entry.endswith('.js') and '..' not in entry",
      "    and len(entry) < 80 and len(entries) < 40):",
      "    home = 'cursor' if root.endswith('.cursor/extensions') else 'code'",
      "    entries.append((ext_id, home, name, entry))",
      "   languages = contrib.get('languages') or []",
      "   if isinstance(languages, list):",
      "    for lang in languages[:3]:",
      "     if not isinstance(lang, dict) or len(langs) >= 48:",
      "      continue",
      "     lid = str(lang.get('id') or '')[:40]",
      "     raw_ext = lang.get('extensions') or []",
      "     if not isinstance(raw_ext, list):",
      "      continue",
      "     suffix = []",
      "     for item in raw_ext[:6]:",
      "      text = str(item or '')",
      "      if text.startswith('.') and len(text) <= 8:",
      "       suffix.append(text)",
      "     if lid and suffix:",
      "      langs.append((label, lid, ','.join(suffix)))",
      "  for container_id, items in views.items():",
      "   if not isinstance(items, list):",
      "    continue",
      "   raw_container = titles.get(str(container_id), container_id)",
      "   container = plain(raw_container, nls)",
      "   for view in items:",
      "    if not isinstance(view, dict) or len(out) >= 60:",
      "     continue",
      "    vid = str(view.get('id') or '')",
      "    key = ext_id + ':' + vid",
      "    if not pat.match(vid) or key in seen:",
      "     continue",
      "    seen.add(key)",
      "    name = plain(view.get('name') or vid, nls)",
      "    out.append((vid, name, label, container))",
      "def cell(value):",
      " text = str(value or '-').replace('\\n', ' ').strip() or '-'",
      " return text[:60]",
      "def wide(value):",
      " text = str(value or '-').replace('\\n', ' ').strip() or '-'",
      " return text[:120]",
      "print('@@VIEWS@@')",
      "for vid, name, label, container in out:",
      " print(cell(vid))",
      " print(cell(name))",
      " print(cell(label))",
      " print(cell(container))",
      "print('@@EXTS@@')",
      "for ext_id, label, ver, detail in exts:",
      " print(cell(ext_id))",
      " print(cell(label))",
      " print(cell(ver))",
      " print(cell(detail))",
      "print('@@LANG@@')",
      "for owner, lid, suffix in langs:",
      " print(cell(owner))",
      " print(cell(lid))",
      " print(wide(suffix))",
      "print('@@ENTRY@@')",
      "for ext_id, home, folder, entry in entries:",
      " print(cell(ext_id))",
      " print(cell(home))",
      " print(wide(folder))",
      " print(wide(entry))",
    ].join("\n");
    const session = `ext-views-${Math.random().toString(36).slice(2, 8)}`;
    hostCall("/api/write", { root: "/tmp", path: "skill-studio-ext-views.py", text: script }).then(() => hostCall("/api/exec", { root: "/tmp", session, command: "python3 skill-studio-ext-views.py" })).then(async (result) => {
      await hostCall("/api/exec", { action: "close", root: "/tmp", session });
      if (cancel) return;
      const raw = markedBlock(result.output, "@@VIEWS@@");
      const splitAt = raw.indexOf("\n@@EXTS@@");
      const viewRaw = splitAt >= 0 ? raw.slice(0, splitAt) : raw;
      const extRaw = splitAt >= 0 ? raw.slice(splitAt + "\n@@EXTS@@".length) : "";
      const lines = viewRaw.split("\n").map((line) => line.trim()).filter(Boolean);
      const packs = [];
      for (let index = 0; index + 3 < lines.length; index += 4) {
        packs.push({
          id: lines[index],
          name: lines[index + 1],
          extensionName: lines[index + 2],
          container: lines[index + 3] === "-" ? "" : lines[index + 3],
        });
      }
      const langAt = extRaw.indexOf("\n@@LANG@@");
      const extOnly = langAt >= 0 ? extRaw.slice(0, langAt) : extRaw;
      const afterLang = langAt >= 0 ? extRaw.slice(langAt + "\n@@LANG@@".length) : "";
      const entryAt = afterLang.indexOf("\n@@ENTRY@@");
      const langRaw = entryAt >= 0 ? afterLang.slice(0, entryAt) : afterLang;
      const entryRaw = entryAt >= 0 ? afterLang.slice(entryAt + "\n@@ENTRY@@".length) : "";
      const extLines = extOnly.split("\n").map((line) => line.trim()).filter((line) => line && line !== "@@EXTS@@");
      const entryLines = entryRaw.split("\n").map((line) => line.trim()).filter((line) => line && line !== "@@ENTRY@@");
      const entries = new Map();
      for (let index = 0; index + 3 < entryLines.length; index += 4) {
        const folder = entryLines[index + 2];
        const file = entryLines[index + 3];
        if (!/^[\w.+-]{1,120}$/.test(folder) || !/^[\w./-]{1,80}$/.test(file) || file.includes("..") || !file.endsWith(".js")) continue;
        entries.set(entryLines[index], { home: entryLines[index + 1] === "cursor" ? "cursor" : "code", folder, file });
      }
      const found = [];
      for (let index = 0; index + 3 < extLines.length; index += 4) {
        found.push({
          id: extLines[index],
          name: extLines[index + 1],
          version: extLines[index + 2] === "-" ? "" : extLines[index + 2],
          detail: extLines[index + 3] === "-" ? "" : extLines[index + 3],
          entry: entries.get(extLines[index]) || null,
        });
      }
      const langLines = langRaw.split("\n").map((line) => line.trim()).filter((line) => line && line !== "@@LANG@@");
      const languages = [];
      for (let index = 0; index + 2 < langLines.length; index += 3) {
        const extensions = langLines[index + 2].split(",").filter((item) => /^\.[A-Za-z0-9]+$/.test(item));
        if (!langLines[index + 1] || !extensions.length) continue;
        languages.push({ owner: langLines[index], id: langLines[index + 1], extensions });
      }
      setDiskViews(mergeEditorViews(packs));
      setDiskExtensions(found);
      if (!hostCatalogRef.current) setLocalLangs(languages);
    });
    return () => {
      cancel = true;
      window.removeEventListener("message", onMessage);
      window.removeEventListener("message", onPluginReply);
      window.removeEventListener("message", onPluginMessage);
      hostCall("/api/exec", { action: "close", root: "/tmp", session });
    };
  }, []);
  useEffect(() => {
    const frame = htmlDebugRef.current?.frame;
    const host = htmlHostRef.current;
    if (!frame || !host) return undefined;
    frame.hidden = false;
    if (frame.parentElement !== host) host.appendChild(frame);
    return undefined;
  }, [htmlStage, debugAt]);
  useEffect(() => {
    if (!active) return undefined;
    const path = active;
    const text = String(files[path] ?? "");
    let cancel = false;
    const timer = setTimeout(async () => {
      const found = [...lintText(path, text), ...typeProblems(path, text, files)];
      if (/\.py$/i.test(path) && text.length <= 200000) {
        const wrote = await hostCall("/api/write", { root: "/tmp", path: "skill-studio-lint.py", text });
        if (wrote.ok) {
          const check = await hostCall("/api/check", { root: "/tmp", path: "skill-studio-lint.py" });
          if (!check.ok) {
            const message = String(check.message || "Syntax error").split("\n").find((line) => line.trim()) || "Syntax error";
            found.push({ line: Number(check.line) || 1, message: message.slice(0, 180) });
          }
        }
      }
      if (cancel) return;
      setProblems(found.map((item) => ({ id: `${path}:${item.line}:${item.message}`, path, line: item.line, message: item.message })));
    }, 500);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [active, files]);
  useEffect(() => {
    if (debugAt?.stack) setStackHold(debugAt.stack);
  }, [debugAt]);
  const shownEditorViews = (editorViews ?? (diskViews ? mergeEditorViews(diskViews, collectEditorViews(extensions.filter((item) => item.installed !== false))) : null))?.filter((view) => !hiddenLocalExt.has(view.extensionName)) ?? null;
  const fileEditor = editorOwnerFor(active, hostEditors, hostExtensions, localLangs, shownEditorViews);
  const listedExtensions = hostExtensions ?? diskExtensions;
  const studioTasks = projectTasks(files);
  const shownProblems = [...problems.filter((item) => !lspCovered.includes(item.path)), ...taskProblems, ...lspProblems];
  const fileOutline = callOutline(active, files[active]);
  const ready = skillPlan(files, active);
  if (!extensionHostRef.current) extensionHostRef.current = createExtensionHost();
  extensionHostRef.current.sync(extensions);
  if (active) extensionHostRef.current.activateForPath(active);
  const [termActive, setTermActive] = useState("");
  const [termSplit, setTermSplit] = useState("");
  const [termMenu, setTermMenu] = useState("");
  const [termH, setTermH] = useState(320);
  const [termLine, setTermLine] = useState("");
  const [started, setStarted] = useState(false);
  const [canResume, setCanResume] = useState(false);
  const [lanes, setLanes] = useState([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [compare, setCompare] = useState(null);
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 799px)").matches);
  const [drawer, setDrawer] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolsBox, setToolsBox] = useState(null);
  const [settingsBox, setSettingsBox] = useState(null);
  const [skillOpen, setSkillOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [cursorPos, setCursorPos] = useState({ ln: 1, col: 1 });
  const [collapsedNodes, setCollapsedNodes] = useState(() => new Set());
  const [chartFull, setChartFull] = useState(false);
  const logRef = useRef(null);
  const resumeRef = useRef(null);
  const undoRef = useRef([]);
  const redoRef = useRef([]);
  const editMark = useRef("");
  const selectionRef = useRef({ start: 0, end: 0 });
  const [diffMode, setDiffMode] = useState("file");
  const [fileView, setFileView] = useState("auto");
  const [baselines, setBaselines] = useState({});
  const [versions, setVersions] = useState([]);
  const [historyView, setHistoryView] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [review, setReview] = useState(null);
  const reviewRef = useRef(null);
  const [envName, setEnvName] = useState("dev");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [uploadName, setUploadName] = useState("");
  const [customModels, setCustomModels] = useState(() => readCustomModels(globalThis.localStorage));
  const [modeOpen, setModeOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelMenuBox, setModelMenuBox] = useState(null);
  const modelButtonRef = useRef(null);
  const [modelQuery, setModelQuery] = useState("");
  const [modelPinned, setModelPinned] = useState("grok-4.7");
  const [modelOpts, setModelOpts] = useState(readModelOpts);
  const [modelEdit, setModelEdit] = useState("");
  const [modelConns, setModelConns] = useState(readModelConns);
  const [users, setUsers] = useState(readUsers);
  const [activeUserId, setActiveUserId] = useState(() => readActiveUserId(readUsers()));
  const [modelKeys, setModelKeys] = useState(() => readModelKeys(readActiveUserId(readUsers())));
  const [connDraft, setConnDraft] = useState({ id: "", endpoint: "", key: "" });
  function setModelOpt(id, patch) {
    setModelOpts((current) => {
      const next = { ...current, [id]: { ...modelChoice(id, current), ...patch } };
      try { globalThis.localStorage?.setItem(MODEL_OPTS_KEY, JSON.stringify(next)); } catch { /* keep in memory */ }
      return next;
    });
  }
  function rememberModelLink(id, endpoint, key) {
    const clean = endpoint.trim();
    setModelConns((current) => {
      const next = { ...current };
      if (clean) next[id] = { endpoint: clean };
      else delete next[id];
      try { globalThis.localStorage?.setItem(MODEL_CONN_KEY, JSON.stringify(next)); } catch { /* keep in memory */ }
      return next;
    });
    setModelKeys((current) => {
      const next = { ...current };
      if (key) next[id] = key;
      else delete next[id];
      try {
        const vault = readKeyVault();
        vault[activeUserId] = next;
        globalThis.localStorage?.setItem(MODEL_KEY_STORE, JSON.stringify({ users: vault }));
      } catch { /* keep in memory */ }
      return next;
    });
  }
  function selectUser(id, list = users) {
    const match = list.find((item) => item.id === id) || list[0];
    if (!match) return;
    const keys = keysForUser(match.id);
    setActiveUserId(match.id);
    setModelKeys(keys);
    setConnDraft((draft) => (draft.id ? { ...draft, key: keys[draft.id] || "" } : draft));
    try { globalThis.localStorage?.setItem(USER_ID_KEY, match.id); } catch { /* keep in memory */ }
    setStatus(`${t.userSwitched} ${match.name}`);
  }
  function linkAccount(profile) {
    const account = publicAccount({
      id: `${profile?.provider || ""}:${profile?.subject || ""}`,
      name: profile?.name,
      provider: profile?.provider,
      login: profile?.login,
      email: profile?.email,
      avatar: profile?.avatar,
    });
    if (!account?.provider) return;
    const current = readUsers();
    const next = current.some((item) => item.id === account.id)
      ? current.map((item) => (item.id === account.id ? account : item))
      : [...current, account].slice(0, 20);
    setUsers(next);
    try { globalThis.localStorage?.setItem(USER_LIST_KEY, JSON.stringify(next)); } catch { /* keep in memory */ }
    selectUser(account.id, next);
  }
  function applyUnifiedUser(session) {
    if (!session?.user?.email) return;
    linkAccount({
      provider: "wealthguide",
      subject: String(session.user.id || session.user.email),
      name: session.user.name || session.user.email,
      email: session.user.email,
      avatar: session.user.picture || "",
    });
    setStudioAuthRevision((value) => value + 1);
  }
  function loginCopy() {
    return lang === "zh" || lang === "zh-Hant";
  }
  function loginDetail(payload, fallback) {
    if (typeof payload?.detail === "string" && payload.detail) return payload.detail;
    if (typeof payload?.message === "string" && payload.message) return payload.message;
    return fallback;
  }
  async function postAuth(pathname, body) {
    const response = await fetch(`${studioAuthOrigin()}${pathname}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, payload };
  }
  function finishStudioLogin(payload) {
    applyUnifiedUser(saveUnifiedSession(payload));
    setLoginPassword("");
    setLoginOpen(false);
    setLoginToken("");
    setLoginVerify("loading");
    setStatus(loginCopy() ? "已登录。" : "Signed in.");
    assignSsoBootstrap(payload?.sso_bootstrap_token);
  }
  function refreshLoginCheck() {
    setLoginToken("");
    setLoginVerify("loading");
    setLoginWidgetKey((key) => key + 1);
  }
  function startUnifiedLogin() {
    setLoginError("");
    setLoginStep("email");
    setLoginPassword("");
    setLoginActivation("");
    setLoginExists(true);
    setLoginToken("");
    setLoginVerify("loading");
    setLoginOpen(true);
  }
  function closeStudioLogin() {
    setLoginOpen(false);
    setLoginToken("");
    setLoginVerify("loading");
  }
  useEffect(() => {
    if (!loginOpen || loginStep === "activation") return undefined;
    const siteKey = turnstileSiteKey();
    let widgetId;
    let cancelled = false;
    let generation = 0;
    setLoginToken("");
    setLoginVerify("loading");
    const renderWidget = () => {
      if (cancelled || !loginWidget.current || !window.turnstile || !siteKey) return;
      if (widgetId !== undefined) window.turnstile.remove(widgetId);
      const mine = ++generation;
      setLoginToken("");
      setLoginVerify("ready");
      widgetId = window.turnstile.render(loginWidget.current, {
        sitekey: siteKey,
        theme: theme === "white" ? "light" : "dark",
        action: "login",
        appearance: "always",
        execution: "render",
        callback: (token) => {
          if (cancelled || mine !== generation || !token) return;
          setLoginToken(token);
          setLoginVerify("success");
        },
        "before-interactive-callback": () => {
          if (cancelled || mine !== generation) return;
          setLoginToken("");
          setLoginVerify("ready");
        },
        "expired-callback": () => {
          if (cancelled || mine !== generation) return;
          setLoginToken("");
          setLoginVerify("ready");
        },
        "error-callback": () => {
          if (cancelled || mine !== generation) return;
          setLoginToken("");
          setLoginVerify("error");
        },
      });
    };
    if (window.turnstile) renderWidget();
    else {
      const existing = document.querySelector("script[data-skill-studio-turnstile]");
      if (existing) existing.addEventListener("load", renderWidget, { once: true });
      else {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.dataset.skillStudioTurnstile = "1";
        script.addEventListener("load", renderWidget, { once: true });
        document.head.appendChild(script);
      }
    }
    return () => {
      cancelled = true;
      if (widgetId !== undefined && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [loginOpen, loginWidgetKey, loginStep, theme]);
  function loadGoogleIdentity() {
    if (window.google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.querySelector("script[data-investpro-google]");
      const script = existing || document.createElement("script");
      const done = () => (window.google?.accounts?.id ? resolve() : reject(new Error("google")));
      script.addEventListener("load", done, { once: true });
      script.addEventListener("error", () => reject(new Error("google")), { once: true });
      if (!existing) {
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.dataset.investproGoogle = "1";
        document.head.appendChild(script);
      } else done();
    });
  }
  async function startGoogleLogin() {
    if (loginBusy) return;
    const copy = loginCopy();
    setLoginBusy(true);
    setLoginError("");
    try {
      await loadGoogleIdentity();
      const clientId = String(import.meta.env?.VITE_GOOGLE_CLIENT_ID || INVESTPRO_GOOGLE_CLIENT_ID);
      const credential = await new Promise((resolve, reject) => {
        let settled = false;
        const finish = (value, failed) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          if (failed) reject(value);
          else resolve(value);
        };
        const timer = window.setTimeout(() => finish(new Error("timeout"), true), 30000);
        window.google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: "popup",
          auto_select: false,
          context: "signin",
          callback: (response) => (response?.credential ? finish(response.credential, false) : finish(new Error("missing"), true)),
        });
        window.google.accounts.id.prompt((notification) => {
          const returned = notification?.getDismissedReason?.() === "credential_returned";
          const closed = notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.() || notification?.isDismissedMoment?.();
          if (!returned && closed) finish(new Error("cancelled"), true);
        });
      });
      const result = await postAuth("/api/auth/google-login", { credential });
      if (result.ok && result.payload?.access_token && result.payload?.user?.email) finishStudioLogin(result.payload);
      else setLoginError(loginDetail(result.payload, copy ? "Google 登录失败，请稍后重试" : "Google login failed, please try again later"));
    } catch {
      setLoginError(copy ? "Google 登录失败，请稍后重试" : "Google login failed, please try again later");
    } finally {
      setLoginBusy(false);
    }
  }
  async function submitStudioLogin(event) {
    event.preventDefault();
    if (loginBusy) return;
    const email = loginEmail.trim();
    const copy = loginCopy();
    if (!email || !email.includes("@")) {
      setLoginError(copy ? "请输入有效的邮箱地址" : "Please enter a valid email address");
      return;
    }
    if (loginStep !== "forgot" && !loginToken) {
      setLoginError(copy ? "请先完成人机验证后再登录" : "Please complete Cloudflare verification before signing in");
      return;
    }
    setLoginBusy(true);
    setLoginError("");
    let usedToken = false;
    try {
      if (loginStep === "forgot") {
        const result = await postAuth("/api/auth/forgot-password", { email });
        if (!result.ok) setLoginError(loginDetail(result.payload, copy ? "暂时无法发送重置邮件。" : "Could not send the reset email."));
        else setLoginStep("forgot-sent");
        return;
      }
      if (loginStep === "email") {
        const result = await postAuth("/api/auth/check-email", { email });
        if (!result.ok || typeof result.payload?.exists !== "boolean") {
          setLoginError(loginDetail(result.payload, copy ? "暂时无法核对邮箱。" : "Could not check this email."));
          return;
        }
        setLoginExists(result.payload.exists);
        setLoginPassword("");
        setLoginStep("password");
        return;
      }
      if (!loginPassword || loginPassword.length < 6) {
        setLoginError(copy ? "密码至少需要6个字符" : "Password must be at least 6 characters");
        return;
      }
      if (loginExists) {
        usedToken = true;
        const result = await postAuth("/api/auth/login", {
          email,
          password: loginPassword,
          turnstile_token: loginToken,
          turnstile_action: "login",
        });
        if (result.payload?.activation_required || result.payload?.needActivation) {
          setLoginActivation(result.payload.email || email);
          setLoginPassword("");
          setLoginStep("activation");
          setLoginError("");
          return;
        }
        if (!result.ok || !result.payload?.access_token || !result.payload?.user?.email) {
          setLoginError(loginDetail(result.payload, copy ? "登录失败，请检查邮箱和密码。" : "Sign-in failed. Check the email and password."));
          return;
        }
        finishStudioLogin(result.payload);
        return;
      }
      usedToken = true;
      const referral = localStorage.getItem("pending_referral_code") || "";
      const result = await postAuth("/api/auth/register", {
        email,
        password: loginPassword,
        ...(referral ? { referral_code: referral } : {}),
      });
      if (!result.ok) {
        setLoginError(loginDetail(result.payload, copy ? "注册失败，请稍后重试。" : "Registration failed. Retry later."));
        return;
      }
      if (referral) localStorage.removeItem("pending_referral_code");
      setLoginActivation(result.payload?.email || email);
      setLoginPassword("");
      setLoginExists(true);
      setLoginStep("activation");
    } catch {
      setLoginError(copy ? "无法连接登录服务。" : "Cannot reach the sign-in service.");
    } finally {
      if (usedToken) refreshLoginCheck();
      setLoginBusy(false);
    }
  }
  async function resendActivation() {
    const email = loginActivation || loginEmail.trim();
    const copy = loginCopy();
    if (!email || loginBusy) return;
    setLoginBusy(true);
    setLoginError("");
    try {
      const result = await postAuth("/api/auth/resend-activation", { email });
      if (!result.ok) setLoginError(loginDetail(result.payload, copy ? "暂时无法重新发送激活邮件。" : "Could not resend the activation email."));
      else setLoginActivation(result.payload?.email || email);
    } catch {
      setLoginError(copy ? "无法连接登录服务。" : "Cannot reach the sign-in service.");
    } finally {
      setLoginBusy(false);
    }
  }
  function signOutUnified() {
    setAccountMenu(false);
    const next = users.filter((item) => item.provider !== "wealthguide" && item.provider !== "google");
    const fallback = next.length ? next : [{ id: "user-1", name: "User 1" }];
    setUsers(fallback);
    try {
      localStorage.removeItem(SSO_SESSION_KEY);
      localStorage.setItem(SSO_LOGOUT_KEY, crypto.randomUUID());
      sessionStorage.removeItem(SSO_STATE_KEY);
      sessionStorage.removeItem(SSO_ATTEMPT_KEY);
      sessionStorage.removeItem(SSO_COOKIE_PUBLISHED_KEY);
      localStorage.setItem(USER_LIST_KEY, JSON.stringify(fallback));
    } catch { /* the shared cookie is still cleared by the logout navigation */ }
    selectUser(fallback[0].id, fallback);
    setStudioAccess({ plan: "free", projects: 1, runsPerMonth: 30, debug: false, agent: false, audit: false, runsUsed: 0 });
    setStudioAuthRevision((value) => value + 1);
    if (pluginSession()) return;
    const logout = authUrl("/api/auth/sso/logout");
    logout.searchParams.set("redirect_uri", cleanStudioUrl());
    openOutside(logout.toString());
  }
  function saveModelLink(id) {
    const endpoint = (connDraft.id === id ? connDraft.endpoint : (modelConns[id]?.endpoint || "")).trim();
    const key = connDraft.id === id ? connDraft.key : (modelKeys[id] || "");
    if (endpoint && !endpoint.startsWith("https://")) {
      setStatus("The model endpoint must be an https URL.");
      return;
    }
    rememberModelLink(id, endpoint, key);
    setStudioModels((models) => {
      if (!models.some((item) => item.id === id)) return models;
      const next = models.map((item) => (item.id === id ? { ...item, endpoint } : item));
      try { globalThis.localStorage?.setItem(EXTRA_MODEL_KEY, JSON.stringify(next)); } catch { /* keep in memory */ }
      return next;
    });
    const label = findModel(id).label;
    setStatus(endpoint && key ? `Saved the API endpoint and key for ${label}.` : `Saved the API settings for ${label}.`);
  }
  const [addModelOpen, setAddModelOpen] = useState(false);
  const [planDraft, setPlanDraft] = useState("");
  const [contexts, setContexts] = useState([]);
  const [databases, setDatabases] = useState(() => {
    try {
      const raw = JSON.parse(globalThis.localStorage?.getItem("skill-studio-databases") || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const [openSources, setOpenSources] = useState({});
  const [dbEditing, setDbEditing] = useState("");
  const [windowMode, setWindowMode] = useState("normal");
  const [runDuration, setRunDuration] = useState("");
  const [runStats, setRunStats] = useState({ runs: 0, ok: 0 });
  const [dbOpen, setDbOpen] = useState(false);
  const [dbTest, setDbTest] = useState(null);
  const [dbForm, setDbForm] = useState({ name: "", type: "PostgreSQL", host: "localhost", port: "5432", database: "", user: "", password: "" });
  const [studioModels, setStudioModels] = useState(readExtraModels);
  const [modelForm, setModelForm] = useState({ name: "", provider: "xAI", endpoint: "", key: "", modes: ["agent", "ask", "plan", "edit"] });
  const [modelsOpen, setModelsOpen] = useState(false);
  const [modelDraft, setModelDraft] = useState("");
  const [modelProvider, setModelProvider] = useState("openai");
  const [expanded, setExpanded] = useState(() => new Set(["project:starter"]));
  const [drawers, setDrawers] = useState({ history: false, preview: false, run: false, connections: false });
  const [explorerW, setExplorerW] = useState(() => readPanes().explorer);
  const [agentW, setAgentW] = useState(() => readPanes().agent);
  const uploadRef = useRef(null);
  const panesRef = useRef(readPanes());
  const badgeRef = useRef({ id: "auto", style: "auto", label: "Auto" });
  const filesRef = useRef(files);
  useEffect(() => {
    const path = active || "";
    const language = lspLanguage(path);
    if (!language) {
      setLspHover(null);
      setLspProblems([]);
      setLspCovered([]);
      setLspEngine("");
      return undefined;
    }
    let cancel = false;
    const timer = setTimeout(async () => {
      const root = diskRootRef.current || previewRootRef.current || "/tmp";
      const opened = {};
      Object.entries(files).forEach(([file, text]) => {
        if (lspLanguage(file) === language) opened[file] = String(text || "");
      });
      const synced = await hostCall("/api/lsp", { action: "sync", language, root, files: opened });
      if (cancel) return;
      if (!synced.ok) {
        const problems = languageProblems(path, files[path]);
        setLspEngine("text");
        setLspCovered([path]);
        setLspProblems(problems.map((item) => ({ id: `lsp:${path}:${item.line}:${item.message}`, path, line: item.line, message: item.message })));
        setLspHover(languageHover(path, files[path], cursorPos.ln, cursorPos.col));
        return;
      }
      setLspEngine(synced.engine || "text");
      setLspCovered(Object.keys(opened));
      setLspProblems((synced.diagnostics || []).map((item) => ({ id: `lsp:${item.path}:${item.line}:${item.message}`, path: item.path, line: item.line, message: item.message })));
      const hover = await hostCall("/api/lsp", { action: "hover", language, root, path, line: cursorPos.ln, character: cursorPos.col });
      if (!cancel) setLspHover(hover.ok && hover.text ? { line: hover.line, text: hover.text } : null);
    }, 500);
    return () => { cancel = true; clearTimeout(timer); };
  }, [active, files, cursorPos.ln, cursorPos.col]);
  useEffect(() => { setExtraCarets([]); setCaretMarks([]); }, [active]);
  useEffect(() => {
    if (!editing) clearCompletion();
    const field = document.querySelector("textarea.editor-input");
    if (!editing || !field || !extraCarets.length) {
      setCaretMarks([]);
      return;
    }
    setCaretMarks(measureCarets(field, extraCarets));
  }, [editing, extraCarets, files, active]);
  useEffect(() => {
    const session = debugRef.current;
    if (!debugAt || !watches.length || !session) {
      setWatchLive({});
      return undefined;
    }
    let cancel = false;
    watchEvalQueue = watchEvalQueue.then(async () => {
      const next = {};
      for (const expression of watches.slice(0, 8)) {
        if (!expression || expression.length > 200 || /[\r\n]/.test(expression)) {
          next[expression] = "—";
          continue;
        }
        if (LINE_DEBUG.has(session)) next[expression] = await evalLineWatch(session, expression);
        else {
          const result = await hostCall("/api/debug", { action: "eval", session, expression });
          next[expression] = result.value || "—";
        }
      }
      if (!cancel) setWatchLive(next);
    }).catch(() => {});
    return () => { cancel = true; };
  }, [debugAt, watches]);
  const runRef = useRef(0);
  const playRef = useRef(0);
  const condaRef = useRef(0);
  const libraryRef = useRef(new Map());
  const codeRef = useRef(null);
  const confirmRef = useRef(null);
  confirmRef.current = confirm;
  const chatRef = useRef(null);
  const allowAgent = Boolean(studioAccess?.agent);
  const mode = studioModeFor(modes[model], allowAgent);

  function updateFiles(next) {
    filesRef.current = next;
    setFiles(next);
  }

  function keepListed(nextFiles, remap = (path) => path) {
    const exists = (path) => Object.prototype.hasOwnProperty.call(nextFiles, path);
    const mapped = (path) => {
      if (!path) return "";
      const dest = remap(path);
      return exists(dest) ? dest : "";
    };
    const keys = orderedPaths(Object.keys(nextFiles));
    const fallback = keys.find((item) => item.endsWith("SKILL.md")) || keys[0] || "";
    setTabs((current) => {
      const next = [];
      current.forEach((path) => {
        const dest = mapped(path);
        if (dest && !next.includes(dest)) next.push(dest);
      });
      if (!next.length && fallback) next.push(fallback);
      return next;
    });
    const nextActive = mapped(active) || fallback;
    setActive(nextActive);
    setTreeMark(mapped(treeMark) || nextActive);
    setDirty((map) => {
      const next = {};
      Object.entries(map).forEach(([path, on]) => {
        const dest = mapped(path);
        if (on && dest) next[dest] = true;
      });
      return next;
    });
    setInlineRows((map) => {
      const next = {};
      Object.entries(map).forEach(([path, rows]) => {
        const dest = mapped(path);
        if (dest) next[dest] = rows;
      });
      return next;
    });
    setBaselines((map) => {
      const next = {};
      Object.entries(map).forEach(([path, text]) => {
        const dest = mapped(path);
        if (dest) next[dest] = text;
      });
      return next;
    });
    setDebugAt((cursor) => {
      if (!cursor) return cursor;
      const dest = mapped(cursor.path);
      return dest ? { ...cursor, path: dest } : null;
    });
    return nextActive;
  }

  function currentFormat() {
    return { indent: indentLabel, eol, encoding };
  }

  function restoreFormat(format) {
    if (!format) return;
    if (format.indent) setIndentLabel(format.indent);
    if (format.eol) setEol(format.eol);
    if (format.encoding) setEncoding(format.encoding);
  }

  function pushUndo(label) {
    undoRef.current.push({ files: { ...filesRef.current }, active, label, format: currentFormat() });
    if (undoRef.current.length > 50) undoRef.current.shift();
    redoRef.current = [];
  }

  function undo() {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push({ files: { ...filesRef.current }, active, label: "redo", format: currentFormat() });
    updateFiles(prev.files);
    markDirtyAgainst(prev.files);
    restoreFormat(prev.format);
    if (prev.active) setActive(prev.active);
    showProcess();
    setIconPanel("");
    setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tone: "warning", text: `Undid ${prev.label || "the last edit"}` }]);
    setStatus("Undid the last edit");
  }

  function redo() {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push({ files: { ...filesRef.current }, active, label: "undo", format: currentFormat() });
    updateFiles(next.files);
    markDirtyAgainst(next.files);
    restoreFormat(next.format);
    if (next.active) setActive(next.active);
    setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tone: "info", text: "Redid the last edit" }]);
    setStatus("Redid the last edit");
  }

  function markDirtyAgainst(nextFiles) {
    setDirty(() => {
      const next = {};
      Object.entries(nextFiles || {}).forEach(([path, text]) => {
        if (baselines[path] != null && baselines[path] !== text) next[path] = true;
      });
      return next;
    });
  }

  function rememberReview(next) {
    reviewRef.current = next;
    setReview(next);
  }

  function clearReviewRows(pending) {
    if (!pending?.files?.length) return;
    setInlineRows((current) => {
      const next = { ...current };
      pending.files.forEach((file) => { delete next[file.path]; });
      return next;
    });
  }

  function addTrace(event) {
    setTraceEvents((items) => [...items, { id: uid(), ...event }]);
  }

  function chooseCommandPolicy(value) {
    setCommandPolicy(value);
    try { globalThis.localStorage?.setItem(COMMAND_POLICY_KEY, value); } catch { /* keep in memory */ }
  }

  function askCommand(script) {
    const names = commandNames(script);
    const missing = names.filter((name) => !allowlist.includes(name));
    if (!names.length || commandPolicy === "everything" || (commandPolicy === "allowlist" && !missing.length)) return Promise.resolve("run");
    setCommandGate({ script, missing });
    return new Promise((resolve) => { commandWait.current = resolve; });
  }

  function settleCommand(choice) {
    const resolve = commandWait.current;
    commandWait.current = null;
    setCommandGate(null);
    resolve?.(choice);
  }

  function stopStream() {
    settleCommand("stop");
    runRef.current += 1;
    playRef.current += 1;
    setBusy(false);
    setCanResume(Boolean(resumeRef.current));
    setProcessStatus("stopped");
    setLanes([]);
    setStatus("Stopped");
    const pending = reviewRef.current;
    if (pending && pending.status === "streaming") {
      clearReviewRows(pending);
      rememberReview({ ...pending, status: "rejected" });
    }
  }

  function resumeStream() {
    const saved = resumeRef.current;
    if (!saved || busy) return;
    streamPlan(saved.plan, { resume: true, text: saved.plan.requestText });
  }

  async function ensureWorkspace() {
    if (diskRootRef.current) return diskRootRef.current;
    const files = {};
    Object.entries(filesRef.current).forEach(([filePath, text]) => {
      if (!filePath || filePath.endsWith("/") || typeof text !== "string") return;
      if (text.startsWith("data:") ? text.length > 1500000 : text.length > 200000) return;
      files[filePath] = text;
    });
    const result = await hostCall("/api/sync", { root: PREVIEW_ROOT, files });
    if (!result.ok) {
      setStatus(result.message || "Could not prepare the preview folder");
      return "";
    }
    previewRootRef.current = result.root || PREVIEW_ROOT;
    setWorkspaceRoot(previewRootRef.current);
    return previewRootRef.current;
  }

  async function ensureRepo(root) {
    if (!root || diskRootRef.current) return root;
    const status = await hostCall("/api/git", { root, action: "status" });
    if (!(status.ok || !/not a Git repository/i.test(status.message || ""))) {
      await hostCall("/api/exec", {
        root,
        session: "preview-git",
        command: "git init -b main",
      });
    }
    const head = await hostCall("/api/exec", { root, session: "preview-git", command: "git rev-parse --verify HEAD" });
    const unborn = !head.ok || /unknown revision|Needed a single revision|ambiguous argument 'HEAD'/i.test(head.output || "");
    if (unborn) {
      await hostCall("/api/exec", {
        root,
        session: "preview-git",
        command: "git -c user.email=skill-studio@localhost -c user.name='Skill Studio' add -A && git -c user.email=skill-studio@localhost -c user.name='Skill Studio' commit -m \"Initial skill\" --allow-empty",
      });
    }
    await hostCall("/api/exec", { action: "close", root, session: "preview-git" });
    return root;
  }

  async function runProjectFile(filePath, override) {
    const root = await ensureWorkspace();
    if (!root) return { ok: false, output: "The preview folder is not ready" };
    const source = override != null ? String(override) : String(filesRef.current[filePath] ?? "");
    if (override != null) {
      const written = await hostCall("/api/write", { root, path: filePath, text: source });
      if (!written.ok) return { ok: false, output: written.message || "Could not preview this edit" };
    }
    const env = pythons.find((item) => item.id === pythonId);
    if (isPythonTest(filePath)) {
      const skill = filePath.includes("/tests/") ? filePath.slice(0, filePath.indexOf("/tests/")) : filePath.slice(0, Math.max(0, filePath.lastIndexOf("/"))) || ".";
      const relative = filePath.startsWith(`${skill}/`) ? filePath.slice(skill.length + 1) : filePath;
      const driver = `${skill}/.studio-test.py`;
      const text = `import runpy\nns = runpy.run_path(${JSON.stringify(relative)})\nran = 0\nfor name, fn in list(ns.items()):\n    if name.startswith("test_") and callable(fn):\n        fn()\n        print(name + " passed")\n        ran += 1\nif not ran:\n    raise SystemExit("No tests ran")\n`;
      const written = await hostCall("/api/write", { root, path: driver, text });
      if (!written.ok) return { ok: false, output: written.message || "Could not write the test runner" };
      const real = await hostCall("/api/python", { root, path: driver, cwd: skill, python: env?.python || "" });
      await hostCall("/api/exec", { root, session: "preview-clean", command: `rm -f ${shellQuote(driver)}` });
      const output = String(real.output || real.message || "").trim();
      return { ok: Boolean(real.ok), output: output || (real.ok ? "No output" : "The test failed"), line: real.line || 0 };
    }
    if (!scriptIsProgram(source)) {
      const checked = await hostCall("/api/check", { root, path: filePath });
      return { ok: Boolean(checked.ok), output: checked.ok ? "Syntax ok" : (checked.message || "Syntax error"), line: checked.line || 0 };
    }
    const real = await hostCall("/api/python", { root, path: filePath, python: env?.python || "" });
    const output = String(real.output || real.message || "").trim();
    return { ok: Boolean(real.ok), output: output || (real.ok ? "No output" : "The script failed"), line: real.line || 0 };
  }

  useEffect(() => {
    if (!active) {
      setLivePreview(null);
      return undefined;
    }
    const proposal = (review?.status === "streaming" || review?.status === "pending")
      ? review.files?.find((file) => file.path === active)?.after
      : undefined;
    const source = proposal != null ? String(proposal) : String(files[active] ?? "");
    if (source.length > 200000) {
      setLivePreview(null);
      return undefined;
    }
    const kind = mediaKind(active, source);
    const visual = ["markdown", "html", "csv", "image"].includes(kind);
    const sql = /\.sql$/i.test(active);
    const python = /\.py$/i.test(active);
    if (!visual && !sql && !python) {
      setLivePreview(null);
      return undefined;
    }
    if (visual) {
      setLivePreview({ path: active, kind, pending: false, local: true, ok: true, output: "" });
      return undefined;
    }
    const seq = liveSeqRef.current + 1;
    liveSeqRef.current = seq;
    setLivePreview((current) => ({ path: active, kind: sql ? "sql" : "run", pending: true, local: false, ok: current?.path === active ? current.ok : true, output: current?.path === active ? current.output : "" }));
    const timer = setTimeout(async () => {
      let next;
      if (sql) {
        const executed = executeSql(source);
        const last = executed.tables?.[executed.tables.length - 1];
        const tableText = last ? [last.caption, last.columns.join(" | "), ...last.rows.map((row) => row.join(" | "))].filter(Boolean).join("\n") : "";
        next = { path: active, kind: "sql", pending: false, local: false, ok: executed.ok, output: [executed.notes.join("\n"), tableText].filter(Boolean).join("\n\n") || "No result" };
      } else {
        const real = await runProjectFile(active, proposal != null ? source : undefined);
        next = { path: active, kind: "run", pending: false, local: false, ok: real.ok, output: real.output };
      }
      if (seq !== liveSeqRef.current) return;
      setLivePreview(next);
    }, 350);
    return () => clearTimeout(timer);
  }, [active, files, review]);

  async function persistPaths(paths) {
    const list = paths.filter((filePath) => filesRef.current[filePath] != null);
    const picked = pickedFilesRef.current;
    if (picked && !diskRootRef.current) {
      for (const filePath of list) {
        const handle = picked.files.get(filePath);
        if (!handle?.createWritable) {
          setStatus(lang === "zh" || lang === "zh-Hant" ? "这个文件不能写回系统选择的文件夹" : "This file cannot be written back to the chosen folder");
          return;
        }
        const writable = await handle.createWritable();
        await writable.write(String(filesRef.current[filePath] ?? ""));
        await writable.close();
      }
      setProblems([]);
      setInlineRows({});
      setDirty((map) => {
        const next = { ...map };
        list.forEach((filePath) => delete next[filePath]);
        return next;
      });
      setStatus(list.length === 1 ? `Saved ${list[0]}` : `Saved ${list.length} files`);
      noteStudioAudit("save", list.length === 1 ? list[0].split("/").pop() : String(list.length));
      return;
    }
    const root = diskRootRef.current || await ensureWorkspace();
    if (!root) {
      setInlineRows({});
      setDirty((map) => {
        const next = { ...map };
        list.forEach((filePath) => delete next[filePath]);
        return next;
      });
      setStatus(list.length ? "Saved in this browser" : "Saved");
      if (list.length) noteStudioAudit("save", list.length === 1 ? list[0].split("/").pop() : String(list.length));
      return;
    }
    for (const filePath of list) {
      const written = await hostCall("/api/write", { root, path: filePath, text: String(filesRef.current[filePath] ?? ""), encoding: encoding === "UTF-16" ? "utf16le" : encoding === "Latin-1" ? "latin1" : "utf8" });
      if (!written.ok) {
        setStatus(written.message || "Save failed");
        return;
      }
      if (filePath.endsWith(".py")) {
        const check = await hostCall("/api/check", { root, path: filePath });
        if (!check.ok) {
          setProblems([{ id: uid(), path: filePath, line: check.line || 1, message: check.message }]);
          setStatus(check.message || "Syntax error");
          return;
        }
      }
    }
    setProblems([]);
    setInlineRows({});
    setDirty((map) => {
      const next = { ...map };
      list.forEach((filePath) => delete next[filePath]);
      return next;
    });
    setStatus(list.length === 1 ? `Saved ${list[0]}` : `Saved ${list.length} files`);
    noteStudioAudit("save", list.length === 1 ? list[0].split("/").pop() : String(list.length));
  }

  async function goToDefinition() {
    const language = lspLanguage(active);
    const root = diskRootRef.current || previewRootRef.current;
    if (language && root) {
      const hit = await hostCall("/api/lsp", {
        action: "definition",
        language,
        root,
        path: active,
        line: cursorPos.ln,
        character: cursorPos.col,
        text: String(filesRef.current[active] || ""),
      });
      if (hit.ok && hit.path && filesRef.current[hit.path] != null) {
        openFile(hit.path);
        setEditing(true);
        setCursorPos({ ln: hit.line || 1, col: hit.col || 1 });
        placeCaret(hit.line || 1, hit.col || 1);
        setStatus(`${hit.path}:${hit.line || 1}`);
        return;
      }
    }
    const text = String(filesRef.current[active] || "");
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const row = lines[(cursorPos.ln || 1) - 1] || "";
    const col = Math.max(0, (cursorPos.col || 1) - 1);
    const word = `${row.slice(0, col).match(/[A-Za-z_]\w*$/)?.[0] || ""}${row.slice(col).match(/^[A-Za-z0-9_]*/)?.[0] || ""}`;
    if (!word) {
      setStatus("Place the cursor on a name");
      return;
    }
    const found = findSymbol(filesRef.current, word, active);
    if (!found) {
      setStatus(`No definition for ${word}`);
      return;
    }
    openFile(found.path);
    setEditing(true);
    setCursorPos({ ln: found.line, col: found.col });
    placeCaret(found.line, found.col);
    setStatus(`${word} is in ${found.path}:${found.line}`);
  }

  function wordAtCursor() {
    const text = String(filesRef.current[active] || "");
    const row = text.split("\n")[(cursorPos.ln || 1) - 1] || "";
    const col = Math.max(0, (cursorPos.col || 1) - 1);
    const hyphen = ["css", "json", "yaml"].includes(lspLanguage(active));
    const at = hyphen
      ? `${row.slice(0, col).match(/[A-Za-z_][\w-]*$/)?.[0] || ""}${row.slice(col).match(/^[\w-]*/)?.[0] || ""}`
      : `${row.slice(0, col).match(/[A-Za-z_]\w*$/)?.[0] || ""}${row.slice(col).match(/^[A-Za-z0-9_]*/)?.[0] || ""}`;
    return at || row.match(/[A-Za-z_]\w*/)?.[0] || "";
  }

  function placeCompletion(textarea) {
    const div = document.createElement("div");
    const style = getComputedStyle(textarea);
    ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing"].forEach((prop) => {
      div.style[prop] = style[prop];
    });
    div.style.position = "absolute";
    div.style.visibility = "hidden";
    div.style.whiteSpace = "pre-wrap";
    div.style.overflowWrap = "anywhere";
    div.style.width = `${Math.max(0, textarea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))}px`;
    const start = textarea.selectionStart || 0;
    div.textContent = textarea.value.slice(0, start);
    const span = document.createElement("span");
    span.textContent = "\u200b";
    div.appendChild(span);
    document.body.appendChild(div);
    const host = textarea.getBoundingClientRect();
    const left = host.left + parseFloat(style.paddingLeft) + span.offsetLeft - textarea.scrollLeft;
    const top = host.top + parseFloat(style.paddingTop) + span.offsetTop - textarea.scrollTop;
    const line = span.offsetHeight || parseFloat(style.lineHeight) || 20;
    div.remove();
    const x = Math.max(8, Math.min(left, window.innerWidth - 288));
    let y = top + line + 4;
    if (y + 220 > window.innerHeight) y = Math.max(8, top - 220);
    return { left: Math.round(x), top: Math.round(y) };
  }

  function clearCompletion() {
    completeSeq.current += 1;
    window.clearTimeout(completeTimer.current);
    setSuggest([]);
    setCompleteBox(null);
    setCompleteSign("");
    setCompleteFrom("");
  }

  function refreshCompletion(field, { force = false } = {}) {
    if (!field || !active || field.selectionStart !== field.selectionEnd) {
      clearCompletion();
      return;
    }
    const result = codeCompletions({
      path: active,
      files: filesRef.current,
      text: field.value,
      caret: field.selectionStart || 0,
      force,
    });
    const language = lspLanguage(active);
    const root = diskRootRef.current || previewRootRef.current || "/tmp";
    const caret = field.selectionStart || 0;
    const before = field.value.slice(0, caret);
    const lines = before.split("\n");
    const prefix = result.prefix || before.match(/[A-Za-z_]\w*$/)?.[0] || "";
    if (result.items.length || result.signature) {
      setSuggest(result.items);
      setCompleteIndex(0);
      setCompletePrefix(prefix);
      setCompleteSign(result.signature || "");
      setCompleteFrom("project");
      setCompleteBox(placeCompletion(field));
      if (force && !language) setStatus(result.items.length ? "Symbols in this project" : "Parameters");
    } else if (!language) {
      clearCompletion();
      if (force) setStatus("No symbols");
      return;
    } else {
      setSuggest([]);
      setCompleteBox(null);
      setCompleteSign("");
      setCompleteFrom("");
    }
    if (!language) return;
    const seq = completeSeq.current + 1;
    completeSeq.current = seq;
    window.clearTimeout(completeTimer.current);
    completeTimer.current = window.setTimeout(() => {
      if (completeSeq.current !== seq || !field.isConnected) return;
      hostCall("/api/lsp", {
        action: "completion",
        language,
        root,
        path: active,
        line: lines.length,
        character: (lines[lines.length - 1]?.length || 0) + 1,
        prefix,
        text: field.value,
      }).then((hit) => {
        if (completeSeq.current !== seq || !field.isConnected) return;
        if (!hit?.ok || !Array.isArray(hit.items) || !hit.items.length) {
          const local = languageCompletion(active, field.value, prefix);
          if (local.length) {
            setSuggest(local);
            setCompleteIndex(0);
            setCompletePrefix(prefix);
            setCompleteSign(result.signature || "");
            setCompleteFrom("text");
            setCompleteBox(placeCompletion(field));
            if (force) setStatus(engineLabel("text", lang === "zh" || lang === "zh-Hant"));
            return;
          }
          if (!result.items.length && !result.signature) {
            clearCompletion();
            if (force) setStatus("No symbols");
          }
          return;
        }
        setSuggest(hit.items);
        setCompleteIndex(0);
        setCompletePrefix(hit.prefix || prefix);
        setCompleteSign(result.signature || "");
        setCompleteFrom(hit.engine || "language");
        setCompleteBox(placeCompletion(field));
        if (force) setStatus(engineLabel(hit.engine, lang === "zh" || lang === "zh-Hant"));
      });
    }, 160);
  }

  function acceptCompletion(item) {
    const field = document.querySelector(".editor-input");
    if (!field || !item?.name) return;
    const pos = field.selectionStart || 0;
    const prefix = completePrefix;
    const next = `${field.value.slice(0, Math.max(0, pos - prefix.length))}${item.name}${field.value.slice(pos)}`;
    const caret = Math.max(0, pos - prefix.length) + item.name.length;
    onEdit(next);
    clearCompletion();
    requestAnimationFrame(() => {
      const node = document.querySelector(".editor-input");
      if (!node) return;
      node.focus();
      node.setSelectionRange(caret, caret);
      syncCaret(node);
    });
  }

  function showReferences() {
    const word = wordAtCursor();
    if (!word) {
      setStatus("Place the cursor on a name");
      return;
    }
    const found = [];
    const pattern = new RegExp(`\\b${word}\\b`);
    Object.entries(filesRef.current).forEach(([filePath, body]) => {
      String(body).split("\n").forEach((line, index) => {
        if (pattern.test(line)) found.push({ path: filePath, line: index + 1, text: line.trim().slice(0, 120) });
      });
    });
    setRefs(found.slice(0, 40));
    clearCompletion();
    setStatus(found.length ? `${found.length} references for ${word}` : `No references for ${word}`);
  }

  function renameSymbol() {
    const word = wordAtCursor();
    if (!word) {
      setStatus("Place the cursor on a name");
      return;
    }
    showReferences();
    setRenameAsk({ word, next: word });
  }

  async function commitRename() {
    const word = renameAsk?.word || "";
    const next = String(renameAsk?.next || "").trim();
    if (!/^[A-Za-z_][\w$-]*$/.test(next) || next === word) {
      setStatus("Use a different name");
      return;
    }
    const language = lspLanguage(active);
    const root = diskRootRef.current || previewRootRef.current || "/tmp";
    let changes = [];
    if (language) {
      const opened = {};
      Object.entries(filesRef.current).forEach(([file, text]) => {
        if (lspLanguage(file) === language && typeof text === "string" && !text.startsWith("data:")) opened[file] = text;
      });
      const renamed = await hostCall("/api/lsp", { action: "rename", language, root, path: active, line: cursorPos.ln, character: cursorPos.col, newName: next, text: String(filesRef.current[active] || ""), files: opened });
      if (renamed.ok && renamed.edits?.length) {
        const grouped = new Map();
        renamed.edits.forEach((edit) => {
          if (!Object.prototype.hasOwnProperty.call(filesRef.current, edit.path)) return;
          grouped.set(edit.path, [...(grouped.get(edit.path) || []), edit]);
        });
        changes = [...grouped].map(([path, edits]) => ({ path, after: applyRangeEdits(filesRef.current[path], edits) }));
      }
    }
    if (!changes.length) changes = symbolEdits(filesRef.current, word, next);
    setRenameAsk(null);
    setRefs([]);
    if (!changes.length) {
      setStatus(`No uses of ${word}`);
      return;
    }
    pushUndo("rename");
    noteStudioAudit("rename", next);
    const merged = { ...filesRef.current };
    changes.forEach((change) => { merged[change.path] = change.after; });
    updateFiles(merged);
    setDirty((map) => {
      const nextDirty = { ...map };
      changes.forEach((change) => { nextDirty[change.path] = true; });
      return nextDirty;
    });
    setStatus(`Renamed ${word} to ${next} in ${changes.length} file${changes.length === 1 ? "" : "s"}`);
  }

  function extractFunction() {
    const field = document.querySelector(".editor-input");
    const start = field?.selectionStart ?? selectionRef.current.start;
    const end = field?.selectionEnd ?? selectionRef.current.end;
    const next = extractSelection(active, filesRef.current[active], start, end);
    if (!next || next === filesRef.current[active]) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "先选中要提取的代码" : "Select the code to extract");
      return;
    }
    pushUndo("extract");
    onEdit(next);
    setStatus(lang === "zh" || lang === "zh-Hant" ? "已提取为 extracted" : "Extracted as extracted");
  }

  function extOn(id) {
    const item = extensions.find((entry) => entry.id === id);
    return Boolean(item && item.installed !== false && item.on !== false);
  }

  function shownLanguage(path) {
    const local = localLangs.find((item) => item.extensions.some((ext) => String(path || "").toLowerCase().endsWith(ext)));
    const claim = extensionHostRef.current.languageClaim(path);
    if (!claim) return local?.id || langLabel(path);
    if (!extensionHostRef.current.activate(claim.extensionId)) return local?.id || "Text";
    return claim.label || local?.id || langLabel(path);
  }

  function runCompare() {
    const text = draft.trim() || EXAMPLES[0].text;
    const currentModel = findModel(model);
    const other = allModels.find((item) => item.id !== currentModel.id) || currentModel;
    setCompare(compareDescriptions(text, { style: currentModel.style, label: currentModel.label }, { style: other.style, label: other.label }));
    setDiffMode("file");
    setEditing(false);
    setRightTab("preview");
  }

  const actionsRef = useRef({});
  actionsRef.current = {
    onSubmit,
    undo,
    redo,
    beginRename,
    toggleTerm,
    foldPanel: () => {
      setTermMenu("");
      if (!termOpen) {
        setBottomTab("terminal");
        setBottomFold(false);
        setTermOpen(true);
        return;
      }
      setBottomFold((folded) => !folded);
    },
    terminalShortcut: (event) => {
      const meta = event.ctrlKey || event.metaKey;
      const inTerm = Boolean(event.target?.closest?.(".term-pane"));
      const inPanel = Boolean(event.target?.closest?.(".term-panel"));
      const typingElsewhere = ["INPUT", "TEXTAREA", "SELECT"].includes(event.target?.tagName) && !inTerm;
      if (event.ctrlKey && !event.metaKey && event.shiftKey && !event.altKey && event.code === "KeyL" && !typingElsewhere) {
        event.preventDefault();
        setBottomTab("terminal");
        setBottomFold(false);
        setTermOpen(true);
        setTermMenu((menu) => (menu === "list" ? "" : "list"));
        return true;
      }
      if (!meta || event.altKey || typingElsewhere) return false;
      if (!(inTerm || inPanel)) return false;
      if (!event.shiftKey && event.code === "KeyA") {
        event.preventDefault();
        const pane = document.querySelector(".term-pane.is-on");
        if (pane) {
          const range = document.createRange();
          range.selectNodeContents(pane);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
        return true;
      }
      if (event.shiftKey && event.code === "KeyC" && inTerm) {
        event.preventDefault();
        const cwd = terminals.find((item) => item.id === termActive)?.cwd || ".";
        void writeClipboard(cwd);
        setStatus(lang === "zh" || lang === "zh-Hant" ? "已复制路径" : "Copied the path");
        return true;
      }
      if (!event.shiftKey && event.code === "KeyC" && inTerm) {
        const text = terminalSelectionText();
        if (text) studioClip = text;
        return false;
      }
      if (!event.shiftKey && event.code === "KeyX" && inTerm) {
        const input = document.querySelector(".term-pane.is-on input");
        if (!(input && document.activeElement === input && input.selectionEnd > input.selectionStart)) return false;
        event.preventDefault();
        const slice = termLine.slice(input.selectionStart, input.selectionEnd);
        void writeClipboard(slice);
        setTermLine(`${termLine.slice(0, input.selectionStart)}${termLine.slice(input.selectionEnd)}`);
        setStatus(lang === "zh" || lang === "zh-Hant" ? "已剪切" : "Cut");
        return true;
      }
      if (!event.shiftKey && event.code === "KeyK") {
        event.preventDefault();
        clearTerminal();
        return true;
      }
      if (!event.shiftKey && event.code === "Backslash") {
        event.preventDefault();
        splitTerminal();
        return true;
      }
      if (event.shiftKey && event.code === "Backspace") {
        event.preventDefault();
        if (termActive) closeTerminal(termActive);
        return true;
      }
      return false;
    },
    deleteSelection,
    startTreePrompt,
    copySelection,
    closeActive: () => closeTab(active),
    saveFile: () => { if (active) void persistPaths([active]); },
    saveAll: () => { void persistPaths(Object.keys(filesRef.current)); },
    newProject: () => setDialog("project"),
    openProject: () => setDialog("disk"),
    goToDefinition,
    showReferences,
    renameSymbol,
    extractFunction,
    palette: () => { setPalette(true); setPaletteQuery(""); setPaletteIndex(0); setBarMenu(""); },
    find: () => setFindOpen("find"),
    replace: () => setFindOpen("replace"),
    findFiles: () => { setRail("search"); setFindOpen("files"); setShowExplorer(true); },
    openRail: (id) => { setMenu(null); setRail(id); setShowExplorer(true); if (id === "files") setFileQuery(""); if (id === "search") requestAnimationFrame(() => document.getElementById("file-search")?.focus()); },
    newFolder: () => { setMenu(null); setRail("files"); setShowExplorer(true); startTreePrompt("folder"); },
    collapseAll: () => { setMenu(null); setTreeOpen({ "": true }); setRail("files"); setShowExplorer(true); setStatus("Collapsed"); },
    openSettings: () => { setMenu(null); setSettingsBox(null); setDialog("settings"); },
    openPython: () => { setMenu(null); setDialog("envs"); },
    openDatabases: () => { setMenu(null); setDbEditing(""); setDbTest(null); setDbOpen(true); },
    openShortcuts: () => { setMenu(null); setDialog("shortcuts"); },
    openSelection: () => {
      const path = treeMark;
      setMenu(null);
      if (!path) return;
      if (treeKind === "dir") {
        setTreeOpen((current) => ({ ...current, [path]: true }));
        setRail("files");
        setShowExplorer(true);
        return;
      }
      openFile(path);
    },
    duplicateSelection: () => duplicateEntry(treeMark, treeKind),
    openHereTerminal: () => {
      const picked = terminalTarget(treeMark, treeKind);
      setMenu(null);
      openTerminal(picked.cwd, picked.label);
      setBottomTab("terminal");
      setBottomFold(false);
      setTermOpen(true);
    },
    copyAbsolute: () => copyTreePath(treeMark || "", false),
    copyRelative: () => copyTreePath(treeMark || "", true),
    copyName: () => copyEntryName(treeMark),
    copyContents: () => { if (treeKind !== "dir") copyEntryContents(treeMark); },
    findHere: () => {
      const path = treeMark || "";
      const folder = treeKind === "dir" ? path : parentOf(path);
      setMenu(null);
      setRail("search");
      setShowExplorer(true);
      setFileQuery(folder ? `${folder}/` : "");
      requestAnimationFrame(() => document.getElementById("file-search")?.focus());
    },
    collapseSelection: () => {
      const path = treeKind === "dir" ? treeMark : "";
      setMenu(null);
      setRail("files");
      setShowExplorer(true);
      if (!path) {
        setTreeOpen({ "": true });
        setStatus("Collapsed");
        return;
      }
      setTreeOpen((current) => {
        const next = { ...current, [path]: false };
        Object.keys(next).forEach((key) => { if (key.startsWith(`${path}/`)) next[key] = false; });
        return next;
      });
      setStatus(`Collapsed ${path.split("/").pop()}`);
    },
    addContext: () => {
      const path = treeMark;
      if (!path || treeKind === "dir") return;
      const text = String(filesRef.current[path] || "").slice(0, 4000);
      setContexts((current) => [...current, { id: uid(), kind: "file", name: path, text }]);
      setMenu(null);
      setStatus(`Added context ${path}`);
    },
    toggleExplorer: () => setShowExplorer((open) => !open),
    togglePanel: () => openBottom("terminal"),
    showProblems: () => openBottom("problems"),
    zoom: (delta) => setZoom((value) => (delta === 0 ? 1 : Math.min(1.6, Math.max(0.7, Math.round((value + delta) * 10) / 10)))),
    exit: () => { void exitStudio(); },
    stop: () => stopStream(),
  };

  useEffect(() => {
    if (!modelMenuOpen) return;
    const place = () => {
      if (modelButtonRef.current) setModelMenuBox(placeModelMenu(modelButtonRef.current));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [modelMenuOpen, agentW]);

  useEffect(() => {
    if (!modelMenuOpen && !modeOpen) return undefined;
    const close = (event) => {
      if (event.target.closest?.(".model-pop, .model-opts, .mode-pop, .skill-pop-wrap, .splitter")) return;
      setModelMenuOpen(false);
      setModelEdit("");
      setModeOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [modelMenuOpen, modeOpen]);

  useEffect(() => {
    if (!completeBox) return undefined;
    const close = (event) => {
      if (event.target.closest?.(".complete-pop, .editor-input")) return;
      setSuggest([]);
      setCompleteBox(null);
      setCompleteSign("");
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [completeBox]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 799px)");
    const apply = () => {
      setNarrow(media.matches);
      if (!media.matches) setDrawer("");
    };
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    function onKey(event) {
      const meta = event.ctrlKey || event.metaKey;
      if ((event.ctrlKey || event.metaKey) && (event.key === "`" || event.code === "Backquote")) {
        event.preventDefault();
        if (event.shiftKey) actionsRef.current.openHereTerminal();
        else actionsRef.current.toggleTerm();
        return;
      }
      if (actionsRef.current.terminalShortcut(event)) return;
      const typing = ["INPUT", "TEXTAREA"].includes(event.target?.tagName);
      if (event.key === "Escape") {
        setMenu(null);
        if (event.target?.classList?.contains("editor-input")) {
          setEditing(false);
          return;
        }
        setTreePrompt(null);
        setAddModelOpen(false);
        setDbOpen(false);
        setModelMenuOpen(false);
        setModelEdit("");
        setModeOpen(false);
        setConfirm(null);
        setHelpOpen(false);
        setProjectOpen(false);
        setBarMenu("");
        setPalette(false);
        setDialog("");
        setFindOpen("");
        setStatusMenu("");
        setRail("files");
        return;
      }
      if (meta && (event.key === "." || event.code === "Period")) {
        event.preventDefault();
        if (event.altKey && !typing) actionsRef.current.copyName();
        else if (!event.altKey) actionsRef.current.stop();
        return;
      }
      if (event.key === "F12") {
        event.preventDefault();
        if (event.shiftKey) actionsRef.current.showReferences();
        else actionsRef.current.goToDefinition();
        return;
      }
      if (event.key === "F2" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.renameSymbol();
        return;
      }
      if (event.key === "F2" && !typing) {
        event.preventDefault();
        actionsRef.current.beginRename();
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && !typing) {
        event.preventDefault();
        actionsRef.current.deleteSelection();
        return;
      }
      if (event.key === "?" && !meta && !["INPUT", "TEXTAREA"].includes(event.target?.tagName)) {
        setHelpOpen((open) => !open);
        return;
      }
      if (!meta) return;
      if (event.shiftKey && event.code.startsWith("Digit")) {
        const railId = ["files", "search", "source", "extensions", "github"][Number(event.code.slice(5)) - 1];
        if (railId) {
          event.preventDefault();
          actionsRef.current.openRail(railId);
          return;
        }
      }
      if (event.altKey && !typing) {
        if (event.code === "KeyN" && event.shiftKey) { event.preventDefault(); actionsRef.current.newProject(); return; }
        if (event.code === "KeyN") { event.preventDefault(); actionsRef.current.newFolder(); return; }
        if (event.code === "BracketLeft") { event.preventDefault(); actionsRef.current.collapseSelection(); return; }
        if (event.code === "KeyP") { event.preventDefault(); actionsRef.current.openPython(); return; }
        if (event.code === "KeyD") { event.preventDefault(); actionsRef.current.openDatabases(); return; }
        if (event.code === "Slash") { event.preventDefault(); actionsRef.current.openShortcuts(); return; }
        if (event.code === "KeyF") { event.preventDefault(); actionsRef.current.findHere(); return; }
        if (event.code === "KeyC" && event.shiftKey) { event.preventDefault(); actionsRef.current.copyContents(); return; }
        if (event.code === "KeyC") { event.preventDefault(); actionsRef.current.copyRelative(); return; }
        if (event.code === "KeyK") { event.preventDefault(); actionsRef.current.addContext(); return; }
      }
      if (!typing && !event.altKey && !event.shiftKey && event.code === "ArrowDown") {
        event.preventDefault();
        actionsRef.current.openSelection();
        return;
      }
      if (!typing && !event.altKey && !event.shiftKey && event.code === "KeyD") {
        event.preventDefault();
        actionsRef.current.duplicateSelection();
        return;
      }
      if (!typing && !event.altKey && event.shiftKey && event.code === "KeyC") {
        event.preventDefault();
        actionsRef.current.copyAbsolute();
        return;
      }
      if (event.code === "Comma" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        actionsRef.current.openSettings();
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "n" && event.shiftKey && !typing) {
        event.preventDefault();
        actionsRef.current.newFolder();
      } else if (key === "n" && !typing) {
        event.preventDefault();
        actionsRef.current.startTreePrompt("file");
      } else if (key === "o") {
        event.preventDefault();
        actionsRef.current.openProject();
      } else if (key === "p" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.palette();
      } else if (key === "f" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.findFiles();
      } else if (key === "f") {
        event.preventDefault();
        actionsRef.current.find();
      } else if (key === "h") {
        event.preventDefault();
        actionsRef.current.replace();
      } else if (key === "e" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.toggleExplorer();
      } else if (key === "m" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.showProblems();
      } else if (key === "j" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.foldPanel();
      } else if (key === "j") {
        event.preventDefault();
        actionsRef.current.togglePanel();
      } else if (key === "b") {
        event.preventDefault();
        actionsRef.current.toggleExplorer();
      } else if (key === "=" || key === "+") {
        event.preventDefault();
        actionsRef.current.zoom(0.1);
      } else if (key === "-" || key === "_") {
        event.preventDefault();
        actionsRef.current.zoom(-0.1);
      } else if (key === "0") {
        event.preventDefault();
        actionsRef.current.zoom(0);
      } else if (key === "q") {
        event.preventDefault();
        actionsRef.current.exit();
      } else if (key === "s" && event.shiftKey) {
        event.preventDefault();
        actionsRef.current.saveAll();
      } else if (key === "s") {
        event.preventDefault();
        actionsRef.current.saveFile();
      } else if (key === "w") {
        event.preventDefault();
        actionsRef.current.closeActive();
      } else if (key === "enter") {
        event.preventDefault();
        actionsRef.current.onSubmit(event);
      } else if (key === "1" || key === "2" || key === "3") {
        event.preventDefault();
        setRightTab(["process", "preview", "chart"][Number(key) - 1]);
        setIconPanel("");
        setDrawer("");
      } else if (key === "b") {
        event.preventDefault();
        setFocusMode((value) => !value);
      } else if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        actionsRef.current.undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        actionsRef.current.redo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (rail !== "source") return undefined;
    let cancel = false;
    (async () => {
      const root = diskRootRef.current || await ensureWorkspace();
      if (!root || cancel) return;
      if (!diskRootRef.current) await ensureRepo(root);
      const result = await hostCall("/api/git", { root, action: "diff" });
      const history = await readGitHistory(root);
      if (!cancel) setGitView(gitSnapshot(result, history));
      if (!cancel) await loadGitRemote(root);
    })();
    return () => { cancel = true; };
  }, [rail, diskRoot, files]);

  useEffect(() => {
    if (!termOpen || bottomFold || bottomTab !== "terminal") return undefined;
    const field = document.querySelector(".term-prompt input");
    field?.focus();
    return undefined;
  }, [termOpen, bottomFold, bottomTab, termActive]);

  useEffect(() => {
    const liveRoot = diskRoot || workspaceRoot;
    if (!liveRoot || !termOpen || bottomTab !== "terminal" || !termActive) return undefined;
    const timer = setInterval(() => {
      hostCall("/api/exec", { action: "read", root: liveRoot, session: termActive }).then((result) => {
        if (!terminalOutput(result?.output).length) return;
        setTerminals((list) => list.map((item) => (item.id === termActive ? { ...item, lines: appendTerminalLines(item.lines, result.output) } : item)));
      });
    }, 700);
    return () => clearInterval(timer);
  }, [diskRoot, workspaceRoot, termOpen, bottomTab, termActive]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages]);

  useEffect(() => {
    const pane = logRef.current?.closest(".agent-scroll");
    if (rightTab === "process" && !iconPanel && pane) pane.scrollTop = 0;
  }, [rightTab, iconPanel]);

  useEffect(() => {
    if (!menu) return undefined;
    const close = () => setMenu(null);
    const timer = window.setTimeout(() => window.addEventListener("click", close), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("click", close);
    };
  }, [menu]);

  useEffect(() => {
    let stop = false;
    const chinese = lang === "zh" || lang === "zh-Hant";
    fetch(`${studioAuthOrigin()}/api/skill-studio/catalog?lang=${chinese ? "zh" : "en"}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (!stop && payload?.plans?.length) setStudioCatalog(payload); })
      .catch(() => {});
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("studio_checkout");
    const sessionId = params.get("session_id");
    const session = readUnifiedSession();
    if (checkout) {
      const url = new URL(window.location.href);
      ["studio_checkout", "session_id"].forEach((key) => url.searchParams.delete(key));
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }
    (async () => {
      if (checkout === "success" && sessionId && session?.accessToken) {
        const response = await fetch(`${studioAuthOrigin()}/api/skill-studio/confirm?session_id=${encodeURIComponent(sessionId)}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
        const payload = response.ok ? await response.json().catch(() => null) : null;
        if (!stop && payload?.entitlement) setStudioAccess(payload.entitlement);
        setStatus(studioPlanMessage(lang, response.ok
          ? { zh: "Skill Studio 套餐已更新", en: "Skill Studio plan updated" }
          : { zh: "付款还没有入账，请稍后刷新", en: "Payment is not applied yet" }));
        return;
      }
      if (!session?.accessToken) {
        if (!stop) setStudioAccess({ plan: "free", projects: 1, runsPerMonth: 30, debug: false, agent: false, audit: false, runsUsed: 0 });
        return;
      }
      const response = await fetch(`${studioAuthOrigin()}/api/skill-studio/entitlement`, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      const payload = response.ok ? await response.json().catch(() => null) : null;
      if (!stop) setStudioAccess(payload?.plan ? payload : { plan: "free", projects: 1, runsPerMonth: 30, debug: false, agent: false, audit: false, runsUsed: 0 });
    })().catch(() => {});
    return () => { stop = true; };
  }, [lang, studioAuthRevision]);

  useEffect(() => {
    if (dialog !== "settings" || !studioAccess?.audit) return undefined;
    const session = readUnifiedSession();
    if (!session?.accessToken) return undefined;
    let stop = false;
    fetch(`${studioAuthOrigin()}/api/skill-studio/audit`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (!stop) setAuditRows(Array.isArray(payload?.items) ? payload.items : []); })
      .catch(() => { if (!stop) setAuditRows([]); });
    return () => { stop = true; };
  }, [dialog, studioAccess]);

  useEffect(() => {
    if (!studioAccess || studioLimits().agent) return;
    setModes((current) => {
      const next = { ...current };
      let changed = false;
      new Set([...Object.keys(next), model]).forEach((id) => {
        if (!next[id] || next[id] === "agent") {
          next[id] = "ask";
          changed = true;
        }
      });
      return changed ? next : current;
    });
  }, [studioAccess, model]);

  useEffect(() => {
    if (unifiedAuthBooted) return undefined;
    unifiedAuthBooted = true;
    if (new URLSearchParams(window.location.search).get("sso_bootstrapped") === "1") {
      sessionStorage.setItem(SSO_COOKIE_PUBLISHED_KEY, "1");
      sessionStorage.removeItem(SSO_ATTEMPT_KEY);
    }
    (async () => {
      const restored = await restoreSsoFromUrl().catch(() => null);
      if (restored) {
        applyUnifiedUser(restored);
        return;
      }
      const saved = readUnifiedSession();
      if (saved) {
        applyUnifiedUser(saved);
        publishStudioCookie();
        return;
      }
      await startSilentSso();
    })();
    return undefined;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const auth = params.get("auth");
    if (!auth || appliedAuth.has(auth)) return undefined;
    appliedAuth.add(auth);
    const clean = () => {
      const next = new URL(window.location.href);
      next.searchParams.delete("auth");
      window.history.replaceState({}, "", `${next.pathname}${next.search}${next.hash}`);
    };
    if (auth === "failed") {
      setStatus(lang === "zh" ? "Google 登录没有完成。" : "Google sign-in did not finish.");
      clean();
      return undefined;
    }
    fetch(`${HOST}/api/auth/ticket?id=${encodeURIComponent(auth)}`)
      .then((response) => response.json())
      .then((result) => {
        if (result.ok && result.profile?.provider === "google") linkAccount(result.profile);
        else setStatus(lang === "zh" ? "Google 登录没有完成。" : "Google sign-in did not finish.");
        clean();
      })
      .catch(() => {
        setStatus(lang === "zh" ? "Google 登录没有完成。" : "Google sign-in did not finish.");
        clean();
      });
    return undefined;
  }, [lang]);

  useEffect(() => {
    if (!accountMenu) return undefined;
    const close = (event) => {
      if (event.target.closest?.(".account-slot")) return;
      setAccountMenu(false);
    };
    const timer = window.setTimeout(() => window.addEventListener("click", close), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("click", close);
    };
  }, [accountMenu]);

  useEffect(() => {
    if (!barMenu) return undefined;
    const close = (event) => {
      if (event.target.closest?.(".menu-item")) return;
      setBarMenu("");
    };
    const timer = window.setTimeout(() => window.addEventListener("click", close), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("click", close);
    };
  }, [barMenu]);

  useEffect(() => {
    if (!toolsOpen) return undefined;
    const close = (event) => {
      if (event.target.closest?.(".rail-tools, .rail-end")) return;
      setToolsOpen(false);
    };
    const timer = window.setTimeout(() => window.addEventListener("click", close), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("click", close);
    };
  }, [toolsOpen]);

  useEffect(() => {
    if (!pythonOpen) return undefined;
    const close = () => setPythonOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [pythonOpen]);

  useEffect(() => {
    if (!editing) return undefined;
    const field = document.querySelector(".editor-input");
    field?.focus();
  }, [editing, active]);

  useEffect(() => {
    if (!statusMenu) return undefined;
    const close = () => setStatusMenu("");
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [statusMenu]);

  useEffect(() => {
    if (busy && codeRef.current) codeRef.current.scrollTop = codeRef.current.scrollHeight;
  }, [files, active, busy]);

  useEffect(() => {
    if (!active) return;
    setExpanded((current) => {
      const next = new Set(current);
      next.add(`project:${projectId}`);
      const parts = active.split("/");
      let acc = "";
      for (let index = 0; index < parts.length - 1; index += 1) {
        acc = acc ? `${acc}/${parts[index]}` : parts[index];
        next.add(`${projectId}:${acc}`);
      }
      if (next.size === current.size) return current;
      return next;
    });
  }, [active, projectId]);

  function capture() {
    return {
      id: projectId,
      name: projectName,
      files: filesRef.current,
      active,
      tabs,
      model,
      modes,
      messages,
      preview,
      meta,
      origin,
      status,
      progress,
      pendingPlan,
      run,
      draft,
    };
  }

  function applyProject(saved) {
    filesRef.current = saved.files || {};
    setFiles(saved.files || {});
    setActive(saved.active || "");
    setTabs(saved.tabs || []);
    setModel(saved.model || "auto");
    setModes(() => {
      const next = { ...defaultModes(), ...(saved.modes || {}) };
      for (const item of customModels) if (!next[item.id]) next[item.id] = studioAccess?.agent ? "agent" : "ask";
      if (studioAccess && !studioAccess.agent) {
        new Set([...Object.keys(next), saved.model || "auto"]).forEach((id) => {
          if (!next[id] || next[id] === "agent") next[id] = "ask";
        });
      }
      return next;
    });
    setMessages(saved.messages || []);
    setPreview(saved.preview || emptyPreview(saved.name));
    setMeta(saved.meta || starterMeta());
    setOrigin(saved.origin || "empty");
    setStatus(saved.status || "");
    setProgress(saved.progress || []);
    setPendingPlan(saved.pendingPlan || null);
    setRun(saved.run || null);
    setDraft(saved.draft || "");
    setProjectName(saved.name);
    setProjectId(saved.id);
    setEditing(false);
  }

  function findModel(id) {
    const extra = studioModels.find((item) => item.id === id) || STUDIO_CATALOG.find((item) => item.id === id);
    if (extra) return extra;
    const custom = customModels.find((item) => item.id === id);
    if (custom) return { ...custom, modes: ["agent", "ask", "plan", "edit"] };
    const builtin = MODELS.find((item) => item.id === id);
    return builtin ? { ...builtin, style: builtin.id, provider: "", modes: ["agent", "ask", "plan", "edit"] } : { id: "grok-4.7", label: "Grok 4.7", style: "grok", provider: "xAI", modes: ["agent", "ask", "plan", "edit"] };
  }

  function toggleExpanded(key) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleDrawer(key) {
    setDrawers((current) => ({ ...current, [key]: !current[key] }));
  }

  function dragPane(which, event) {
    event.preventDefault();
    const splitter = event.currentTarget;
    const startX = event.clientX;
    const start = which === "explorer" ? explorerW : agentW;
    splitter.setPointerCapture(event.pointerId);
    const move = (ev) => {
      const dx = ev.clientX - startX;
      const width = which === "explorer" ? clampPane(start + dx, 180, 460, 232) : clampPane(start - dx, 220, 560, 380);
      panesRef.current = { ...panesRef.current, [which]: width };
      if (which === "explorer") setExplorerW(width);
      else setAgentW(width);
    };
    const up = () => {
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", up);
      localStorage.setItem(PANE_KEY, JSON.stringify(panesRef.current));
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", up);
  }

  function openFile(path) {
    extensionHostRef.current.activateForPath(path);
    setHistoryView(null);
    setDiffMode("file");
    setFileView("auto");
    setEditing(textFileEditable(path, filesRef.current[path]));
    if (splitPath === path) setSplitPath("");
    setLiveReady(false);
    const previous = skillForPath(filesRef.current, active)?.skillPath;
    setActive(path);
    setTabs((current) => (current.includes(path) ? current : [...current, path]));
    const next = skillForPath(filesRef.current, path)?.skillPath;
    if (previous !== next) setRun(simulateRun(filesRef.current, path));
  }

  function openProjectFile(id, path) {
    noteStudioAudit("open", String(path || "").split("/").pop());
    if (id !== projectId) {
      if (busy) return;
      switchProject(id);
    }
    openFile(path);
  }

  function closeTab(path) {
    if (path === splitPath) setSplitPath("");
    setTabs((current) => {
      const next = current.filter((item) => item !== path);
      if (path === active) setActive(next[next.length - 1] || "");
      return next;
    });
  }

  function onFileMenu(event, id, path) {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, projectId: id, path });
  }

  function renameFile(event) {
    event.preventDefault();
    const source = renamePath;
    const name = renameValue.trim();
    if (!source || !name || name.includes("/") || name.includes("..")) return;
    const dest = source.split("/").slice(0, -1).concat(name).join("/");
    if (dest === source || filesRef.current[dest]) return;
    const next = { ...filesRef.current, [dest]: filesRef.current[source] };
    delete next[source];
    updateFiles(next);
    if (active === source) setActive(dest);
    setTabs((current) => current.map((item) => (item === source ? dest : item)));
    setRenamePath("");
    setRenameValue("");
    setStatus(`Renamed ${source} to ${dest}`);
  }

  function deleteSelection() {
    if (!sampleChrome || !treeMark) return;
    setConfirm({ kind: "delete", step: 1, label: `delete ${treeMark}`, path: treeMark, entryKind: treeKind === "dir" ? "dir" : "file" });
  }

  function copySelection() {
    copyTreePath(treeMark, true);
  }

  function deleteFromMenu() {
    const path = menu?.path;
    const id = menu?.projectId;
    const sample = menu?.sample;
    const entryKind = menu?.kind || "file";
    setMenu(null);
    if (sample) {
      if (!path) return;
      setConfirm({ kind: "delete", step: 1, label: `delete ${path}`, path, entryKind });
      return;
    }
    if (!path || id !== projectId) return;
    setActive(path);
    setConfirm({ kind: "delete", step: 1, label: `delete ${path}`, path, entryKind: "file" });
  }

  function selectionParent() {
    if (treeKind === "dir") return treeMark || "";
    return parentOf(treeMark);
  }

  function startTreePrompt(mode) {
    const parent = selectionParent();
    setTreeOpen((current) => ({ ...current, "": true, ...(parent ? { [parent]: true } : {}) }));
    setTreePrompt({ mode, parent, value: "" });
  }

  function beginRename() {
    if (!sampleChrome || !treeMark) return;
    setTreePrompt({ mode: "rename", path: treeMark, parent: parentOf(treeMark), value: treeMark.split("/").pop() });
  }

  function remapPath(path, from, dest) {
    if (path === from) return dest;
    if (from && path.startsWith(`${from}/`)) return dest + path.slice(from.length);
    return path;
  }

  function commitTreePrompt() {
    const prompt = treePrompt;
    const name = String(prompt?.value || "").trim();
    if (!prompt || !name || name.includes("/") || name.includes("..")) {
      if (prompt && !name) setTreePrompt(null);
      return;
    }
    if (prompt.mode === "rename") {
      const source = prompt.path;
      const dest = parentOf(source) ? `${parentOf(source)}/${name}` : name;
      if (dest === source) {
        setTreePrompt(null);
        return;
      }
      const dir = treeKind === "dir" || folders.includes(source) || Object.keys(filesRef.current).some((item) => item.startsWith(`${source}/`));
      if (!dir && filesRef.current[source] == null) return;
      if (dir) {
        const next = {};
        Object.entries(filesRef.current).forEach(([path, text]) => {
          next[remapPath(path, source, dest)] = text;
        });
        updateFiles(next);
        setFolders((list) => [...new Set(list.map((path) => remapPath(path, source, dest)))]);
        setTreeOpen((current) => {
          const open = {};
          Object.entries(current).forEach(([path, value]) => { open[remapPath(path, source, dest)] = value; });
          open[dest] = true;
          return open;
        });
        keepListed(next, (path) => remapPath(path, source, dest));
      } else {
        const next = { ...filesRef.current, [dest]: filesRef.current[source] };
        delete next[source];
        updateFiles(next);
        keepListed(next, (path) => (path === source ? dest : path));
      }
      setTreePrompt(null);
      setStatus(`Renamed ${source} to ${dest}`);
      return;
    }
    const dest = prompt.parent ? `${prompt.parent}/${name}` : name;
    if (prompt.mode === "folder") {
      setFolders((list) => (list.includes(dest) ? list : [...list, dest]));
      setTreeOpen((current) => ({ ...current, [dest]: true, ...(prompt.parent ? { [prompt.parent]: true } : { "": true }) }));
      setTreeMark(dest);
      setTreeKind("dir");
      setStatus(`Created folder ${dest}`);
    } else {
      if (filesRef.current[dest] != null) return;
      updateFiles({ ...filesRef.current, [dest]: "\n" });
      setTreeOpen((current) => ({ ...current, ...(prompt.parent ? { [prompt.parent]: true } : { "": true }) }));
      setTreeKind("file");
      setTreeMark(dest);
      openFile(dest);
      setStatus(`Created ${dest}`);
    }
    setTreePrompt(null);
  }

  function moveEntry(from, toDir) {
    if (!from || from === toDir || (toDir && (toDir === from || toDir.startsWith(`${from}/`)))) return;
    const name = from.split("/").pop();
    const dest = toDir ? `${toDir}/${name}` : name;
    if (!dest || dest === from) return;
    const isDir = !Object.prototype.hasOwnProperty.call(filesRef.current, from) && (folders.includes(from) || Object.keys(filesRef.current).some((item) => item.startsWith(`${from}/`)));
    if (!isDir) {
      if (filesRef.current[from] == null || filesRef.current[dest] != null) return;
      const next = { ...filesRef.current, [dest]: filesRef.current[from] };
      delete next[from];
      updateFiles(next);
      keepListed(next, (path) => (path === from ? dest : path));
    } else {
      const next = {};
      Object.entries(filesRef.current).forEach(([path, text]) => {
        next[remapPath(path, from, dest)] = text;
      });
      updateFiles(next);
      setFolders((list) => [...new Set(list.map((path) => remapPath(path, from, dest)))]);
      setTreeOpen((current) => {
        const open = {};
        Object.entries(current).forEach(([path, value]) => { open[remapPath(path, from, dest)] = value; });
        open[dest] = true;
        if (toDir) open[toDir] = true;
        return open;
      });
      keepListed(next, (path) => remapPath(path, from, dest));
    }
    setStatus(`Moved ${from} to ${dest}`);
  }

  function terminalOutput(text) {
    const kept = [];
    String(text || "").split("\n").forEach((line) => {
      const value = line.replace(/\r/g, "").trim();
      if (!value) return;
      if (/^The default interactive shell is now zsh\b/.test(value)) return;
      if (/^To update your account to use zsh\b/.test(value)) return;
      if (value.includes("support.apple.com/kb/HT208050")) return;
      if (/^source\s+\S+\/activate\s+\S+$/.test(value)) return;
      if (/^conda activate\s+\S+$/.test(value)) return;
      if (/^cd(\s|$)/.test(value) && !value.includes(":")) return;
      if (kept[kept.length - 1] === value) return;
      kept.push(value);
    });
    return kept;
  }

  function appendTerminalLines(lines, text) {
    const next = [...lines];
    const echoed = [...next].reverse().find((line) => line.startsWith("$ "));
    const command = echoed ? echoed.slice(2).trim() : "";
    terminalOutput(text).forEach((line) => {
      if (line === command || next[next.length - 1] === line) return;
      next.push(line);
    });
    return next.slice(-200);
  }

  function folderName() {
    const disk = diskRootRef.current;
    if (disk) {
      const base = disk.split("/").filter(Boolean).pop();
      if (base) return base;
    }
    const tops = new Set();
    Object.keys(filesRef.current).forEach((path) => {
      if (!path || path.startsWith("数据源")) return;
      const name = path.split("/")[0];
      if (name) tops.add(name);
    });
    if (tops.size === 1) return [...tops][0];
    const preview = String(previewRootRef.current || workspaceRoot || "").split("/").filter(Boolean).pop();
    return preview || "workspace";
  }

  function terminalTitle(tab) {
    const label = tab?.label && tab.label !== "." ? tab.label : "";
    const cwd = tab?.cwd && tab.cwd !== "." ? tab.cwd : "";
    return label || cwd || folderName();
  }

  function terminalTarget(path, kind) {
    const picked = path || ".";
    const cwd = kind === "dir" || !path ? (picked === "." ? "." : picked) : (parentOf(picked) || ".");
    const label = !cwd || cwd === "." ? folderName() : cwd;
    return { cwd: cwd || ".", label };
  }

  function openTerminal(dir) {
    const requested = dir && dir !== "." ? dir : ".";
    const cwd = requested !== "." && filesRef.current[requested] != null ? (parentOf(requested) || ".") : requested;
    const label = !cwd || cwd === "." ? folderName() : cwd;
    const env = pythons.find((item) => item.id === pythonId);
    const activate = env?.kind === "conda" && condaBin
      ? `source ${condaBin.slice(0, condaBin.lastIndexOf("/"))}/activate ${env.name}`
      : env?.kind === "conda" ? `conda activate ${env.name}`
        : env?.kind === "venv" && env.where ? `source ${env.where.replace(/\/$/, "")}/bin/activate` : "";
    const id = uid();
    setTerminals((list) => [...list, { id, cwd: cwd || ".", label, env: activate ? env.name : "", lines: activate ? [activate] : [] }]);
    setTermActive(id);
    setTermOpen(true);
    setTermLine("");
    requestAnimationFrame(() => document.querySelector(".term-pane.is-on .term-prompt input, .term-prompt input")?.focus());
    if (diskRootRef.current && activate) {
      hostCall("/api/exec", { root: diskRootRef.current, session: id, command: activate, cwd }).then((result) => {
        if (result.ok) return;
        setTerminals((list) => list.map((item) => (item.id === id ? { ...item, env: "", lines: appendTerminalLines(item.lines, result.message || result.output) } : item)));
      });
    }
    return id;
  }

  function toggleTerm() {
    setBottomTab("terminal");
    if (termOpen && bottomTab === "terminal") {
      setTermOpen(false);
      return;
    }
    if (!terminals.length) {
      const picked = terminalTarget(treeMark, treeKind);
      openTerminal(picked.cwd, picked.label);
      return;
    }
    setBottomFold(false);
    setTermOpen(true);
  }

  function conditionPasses(path, line, locals) {
    const expression = breakWhen[path]?.[line];
    if (!expression) return true;
    const value = watchValue(locals, expression);
    return !["", "—", "False", "false", "0", "None", "undefined", "null"].includes(String(value));
  }

  function pausedStack(path, line) {
    return callFrames(path, line, filesRef.current[path]);
  }

  function commitBreakCondition() {
    if (!breakAsk?.path) return;
    const { path, line } = breakAsk;
    const condition = String(breakAsk.value || "").trim();
    setBreaks((map) => ({ ...map, [path]: [...new Set([...(map[path] || []), line])].sort((left, right) => left - right) }));
    setBreakWhen((map) => ({ ...map, [path]: { ...(map[path] || {}), [line]: condition } }));
    setBreakAsk(null);
    setStatus(condition
      ? (lang === "zh" || lang === "zh-Hant" ? `第 ${line} 行在条件成立时停止` : `Line ${line} stops when the condition is true`)
      : (lang === "zh" || lang === "zh-Hant" ? `第 ${line} 行每次都停止` : `Line ${line} always stops`));
  }

  function toggleBreak(path, line, event) {
    if (!path) return;
    const breakpoint = extensionHostRef.current.breakpointOwner(path);
    if (breakpoint === "python" && !extensionHostRef.current.activate("python")) {
      setStatus("Enable the Python extension to set breakpoints");
      return;
    }
    if (breakpoint === "javascript" && !extensionHostRef.current.activate("javascript")) {
      setStatus("Enable the JavaScript extension to set breakpoints");
      return;
    }
    if (event?.altKey || event?.shiftKey) {
      setBreakAsk({ path, line, value: breakWhen[path]?.[line] || "" });
      setStatus(lang === "zh" || lang === "zh-Hant" ? `填写第 ${line} 行的断点条件` : `Enter a condition for line ${line}`);
      return;
    }
    setBreaks((current) => {
      const list = new Set(current[path] || []);
      if (list.has(line)) list.delete(line);
      else list.add(line);
      return { ...current, [path]: [...list].sort((left, right) => left - right) };
    });
    setBreakWhen((map) => {
      const next = { ...(map[path] || {}) };
      delete next[line];
      return { ...map, [path]: next };
    });
  }

  function editEveryCaret(field, insert, removeBefore = 0, removeAfter = 0) {
    const text = field.value;
    const seen = new Set();
    const carets = [{ start: field.selectionStart || 0, end: field.selectionEnd || 0, primary: true }, ...extraCarets.map((item) => ({ ...item, primary: false }))].filter((caret) => {
      const key = `${caret.start}:${caret.end}`;
      if (seen.has(key) || caret.start < 0 || caret.end > text.length || caret.end < caret.start) return false;
      seen.add(key);
      return true;
    });
    const edits = carets.map((caret) => ({
      from: caret.start === caret.end ? Math.max(0, caret.start - removeBefore) : caret.start,
      to: caret.start === caret.end ? Math.min(text.length, caret.end + removeAfter) : caret.end,
      insert,
      primary: caret.primary,
    })).sort((left, right) => left.from - right.from);
    let next = text;
    [...edits].sort((left, right) => right.from - left.from).forEach((edit) => {
      next = `${next.slice(0, edit.from)}${edit.insert}${next.slice(edit.to)}`;
    });
    let shift = 0;
    let primaryCaret = field.selectionStart || 0;
    const extras = [];
    edits.forEach((edit) => {
      const caret = edit.from + shift + edit.insert.length;
      shift += edit.insert.length - (edit.to - edit.from);
      if (edit.primary) primaryCaret = caret;
      else extras.push({ start: caret, end: caret });
    });
    onEdit(next);
    setExtraCarets(extras);
    requestAnimationFrame(() => {
      const node = document.querySelector(".editor-input");
      if (!node) return;
      node.focus();
      node.setSelectionRange(primaryCaret, primaryCaret);
      syncCaret(node);
    });
  }

  function addNextCaret(field) {
    const text = field.value;
    let from = field.selectionStart || 0;
    let to = field.selectionEnd || 0;
    if (from === to) {
      const before = text.slice(0, from).match(/[A-Za-z0-9_]*$/)?.[0].length || 0;
      const after = text.slice(from).match(/^[A-Za-z0-9_]*/)?.[0].length || 0;
      from -= before;
      to += after;
      if (from === to) return;
      field.setSelectionRange(from, to);
    }
    const needle = text.slice(from, to);
    const taken = new Set([`${from}:${to}`, ...extraCarets.map((item) => `${item.start}:${item.end}`)]);
    let found = text.indexOf(needle, to);
    if (found < 0) found = text.indexOf(needle);
    if (found < 0 || taken.has(`${found}:${found + needle.length}`)) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "没有下一处相同内容" : "No more occurrences");
      return;
    }
    const next = [...extraCarets, { start: found, end: found + needle.length }];
    setExtraCarets(next);
    setStatus(lang === "zh" || lang === "zh-Hant" ? `已选择 ${next.length + 1} 处` : `${next.length + 1} cursors`);
  }

  function debugPath(file) {
    const abs = String(file || "");
    const roots = [diskRootRef.current, previewRootRef.current].filter(Boolean);
    for (const root of roots) {
      if (abs === root || abs.startsWith(`${root}/`)) {
        const rel = abs.slice(root.length).replace(/^\//, "");
        if (filesRef.current[rel] != null) return rel;
      }
    }
    return Object.keys(filesRef.current).find((path) => abs.endsWith(`/${path}`)) || "";
  }

  function applyDebug(fallback, result) {
    setBottomTab("debug");
    setBottomFold(false);
    setTermOpen(true);
    if (!result || result.done || result.ok === false) {
      debugRef.current = "";
      setDebugAt(null);
      setStatus(result?.message || "Debug finished");
      return;
    }
    const file = debugPath(result.file) || fallback;
    const total = String(filesRef.current[file] || "").split("\n").length || 1;
    const line = Math.min(total, Math.max(1, Number(result.line) || 1));
    setDebugAt({ path: file, line, total, message: result.message || "", locals: result.locals || "", output: result.output || "", stack: result.stack || "" });
    setCursorPos({ ln: line, col: 1 });
    setActive(file);
    setTabs((current) => (current.includes(file) ? current : [...current, file]));
    setStatus(result.message || `Paused at ${file.split("/").pop()}:${line}`);
  }

  function studioLimits() {
    const base = studioAccess || { plan: "free", projects: 1, runsPerMonth: 30, debug: false, agent: false, audit: false, runsUsed: 0 };
    if (!localPreviewHost() || readUnifiedSession()?.accessToken) return base;
    return { ...base, debug: true, agent: true };
  }
  function noteStudioAudit(event, detail = "") {
    if (!studioLimits().audit) return;
    const session = readUnifiedSession();
    if (!session?.accessToken) return;
    const text = String(detail || "").slice(0, 180);
    void fetch(`${studioAuthOrigin()}/api/skill-studio/audit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ event, detail: text }),
    }).catch(() => {});
  }
  function auditLabel(event) {
    const chinese = lang === "zh" || lang === "zh-Hant";
    const labels = chinese
      ? { run: "运行", save: "保存", debug: "调试", open: "打开", rename: "重命名", terminal: "终端", plan: "套餐" }
      : { run: "Run", save: "Save", debug: "Debug", open: "Open", rename: "Rename", terminal: "Terminal", plan: "Plan" };
    return labels[event] || event;
  }
  function takeLocalRun(limits) {
    const used = Number(sessionStorage.getItem("skill-studio-free-runs") || "0");
    if (used >= limits.runsPerMonth) {
      setStatus(studioPlanMessage(lang, { zh: "本月 Skill 运行额度已用完", en: "This month's Skill runs are used up" }));
      return false;
    }
    sessionStorage.setItem("skill-studio-free-runs", String(used + 1));
    return true;
  }
  async function consumeStudioRun() {
    const limits = studioLimits();
    const session = readUnifiedSession();
    if (!session?.accessToken) return takeLocalRun(limits);
    try {
      const response = await fetch(`${studioAuthOrigin()}/api/skill-studio/runs`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      if (response.status === 402) {
        setStatus(studioPlanMessage(lang, { zh: "本月 Skill 运行额度已用完", en: "This month's Skill runs are used up" }));
        return false;
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status >= 500) return takeLocalRun(limits);
        setStatus(studioPlanMessage(lang, { zh: "暂时无法核对该次运行", en: "Could not check this run against the plan" }));
        return false;
      }
      const payload = await response.json().catch(() => null);
      if (payload?.plan) setStudioAccess(payload);
      return true;
    } catch {
      return takeLocalRun(limits);
    }
  }
  async function chooseStudioPlan(plan) {
    if (!plan || plan.id === studioLimits().plan || plan.id === "free") return;
    const session = readUnifiedSession();
    if (!session?.accessToken) {
      startUnifiedLogin();
      return;
    }
    setStudioPay(plan.id);
    try {
      const response = await fetch(`${studioAuthOrigin()}/api/skill-studio/checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({ plan: plan.id, billing_period: studioBill, return_url: pluginSession() ? `${PUBLIC_STUDIO}/` : cleanStudioUrl() }),
      });
      const payload = await response.json().catch(() => ({}));
      const detail = typeof payload.detail === "string" ? payload.detail : "";
      if (!response.ok || typeof payload.url !== "string" || !payload.url.startsWith("https://")) {
        setStatus(detail || studioPlanMessage(lang, { zh: "暂时无法打开收银台", en: "Checkout is unavailable" }));
        return;
      }
      openOutside(payload.url);
    } finally {
      setStudioPay("");
    }
  }
  async function startDebug(path, line = 1, message = "") {
    const file = typeof path === "string" && filesRef.current[path] != null ? path : active;
    if (!file || filesRef.current[file] == null) {
      setStatus("Open a file to debug");
      return;
    }
    noteStudioAudit("debug", String(file).split("/").pop());
    const points = [];
    const pythonFile = String(file).endsWith(".py");
    Object.entries(breaks).forEach(([itemPath, list]) => {
      if (itemPath !== file && !(pythonFile && String(itemPath).endsWith(".py"))) return;
      list.forEach((item) => points.push({ path: itemPath, line: item }));
    });
    if (!points.some((item) => item.path === file)) points.push({ path: file, line: Math.max(1, Number(line) || 1) });
    setActive(file);
    setTreeMark(file);
    setTreeKind("file");
    setTabs((current) => (current.includes(file) ? current : [...current, file]));
    setBottomTab("debug");
    setBottomFold(false);
    setTermOpen(true);
    const debugKind = extensionHostRef.current.debuggerOwner(file);
    const nodeFile = /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx)$/i.test(file);
    if (pythonFile) {
      const root = await ensureWorkspace();
      if (root) {
        const session = "dbg-session";
        const env = pythons.find((item) => item.id === pythonId);
        const result = await hostCall("/api/debug", { action: "start", root, path: file, session, points, python: env?.python || "" });
        if (result && result.ok !== false && result.done !== true && result.line) {
          debugRef.current = session;
          applyDebug(file, result);
          return;
        }
        debugRef.current = "";
        if (result?.message) message = result.message;
      }
    }
    if (nodeFile) {
      const root = await ensureWorkspace();
      if (root) {
        const result = await hostCall("/api/debug", { action: "start", runtime: "node", root, path: file, session: "dbg-node", points });
        if (result && result.ok !== false && result.done !== true && result.line) {
          debugRef.current = "dbg-node";
          applyDebug(file, result);
          return;
        }
        debugRef.current = "";
        if (result?.message) message = result.message;
      }
    }
    const traceKind = /\.(sh|bash)$/i.test(file) ? "shell" : /\.rb$/i.test(file) ? "ruby" : /\.pl$/i.test(file) ? "perl" : "";
    if (traceKind) {
      const root = await ensureWorkspace();
      if (root) {
        const session = `dbg-${traceKind}`;
        const result = await hostCall("/api/debug", { action: "start", runtime: traceKind, root, path: file, session, points });
        if (result && result.ok !== false && result.done !== true && result.line) {
          debugRef.current = session;
          applyDebug(file, result);
          return;
        }
        debugRef.current = "";
        if (result?.message) message = result.message;
      }
    }
    const paused = points.find((item) => item.path === file)?.line || 1;
    const jsFile = /\.(js|mjs|cjs)$/i.test(file);
    const shellFile = /\.(sh|bash)$/i.test(file);
    if (jsFile && debugKind?.type === "javascript" && extensionHostRef.current.activate("javascript")) {
      debugRef.current = "js";
      ensureJsDebug();
      applyDebug(file, { ok: true, line: paused, message: lang === "zh" || lang === "zh-Hant" ? "JavaScript 调试器已暂停" : "Paused in the JavaScript debugger." });
      return;
    }
    if (shellFile && debugKind?.type === "shell" && extensionHostRef.current.activate("shell")) {
      debugRef.current = "shell";
      applyDebug(file, { ok: true, line: paused, message: lang === "zh" || lang === "zh-Hant" ? "Shell 调试器已暂停。单步会执行当前行。" : "Paused in the shell debugger. Step runs the current line." });
      return;
    }
    const extra = runtimeFor(file);
    const stops = new Set(points.filter((item) => item.path === file).map((item) => item.line));
    if (extra?.kind === "sql") {
      try {
        const session = await createSqlSession();
        const units = sqlStatements(String(filesRef.current[file] || ""));
        const first = units.findIndex((unit) => sqlUnitHit(unit, stops));
        sqlDebugRef.current?.close?.();
        sqlDebugRef.current = { ...session, units, index: first >= 0 ? first : 0 };
        debugRef.current = "sql";
        applyDebug(file, { ok: true, line: units[sqlDebugRef.current.index]?.line || paused, message: lang === "zh" || lang === "zh-Hant" ? "SQL 调试器已暂停。单步执行下一条语句，监视会在这个数据库里求值。" : "Paused in the SQL debugger. Step runs the next statement, and watches evaluate in this database." });
        return;
      } catch (error) {
        message = error?.message || message;
      }
    }
    if (extra?.kind === "html") {
      const session = openHtmlDebug(String(filesRef.current[file] || ""));
      const first = session.units.findIndex((unit) => stops.has(unit.line));
      session.index = first >= 0 ? first : 0;
      debugRef.current = "html";
      applyDebug(file, { ok: true, line: session.units[session.index]?.line || paused, message: lang === "zh" || lang === "zh-Hant" ? "HTML 调试器已暂停。单步执行下一条脚本，监视在这个页面里求值。" : "Paused in the HTML debugger. Step runs the next script line, and watches evaluate in this page." });
      setHtmlStage((value) => value + 1);
      return;
    }
    if (extra?.kind === "json" || extra?.kind === "yaml" || extra?.kind === "css") {
      const model = openDataModel(extra.kind, String(filesRef.current[file] || ""));
      const stops = new Set(points.filter((item) => item.path === file).map((item) => item.line));
      const first = model.units.findIndex((unit) => stops.has(unit.line));
      const index = first >= 0 ? first : 0;
      dataDebugRef.current = { ...model, index };
      debugRef.current = extra.kind;
      const pausedLine = model.error ? model.line : (model.units[index]?.line || paused);
      const note = model.error
        ? model.error
        : (lang === "zh" || lang === "zh-Hant"
          ? `${extra.label} 调试器已暂停。单步走到下一条，监视会在这份内容里求值。`
          : `Paused in the ${extra.label} debugger. Step moves to the next entry, and watches evaluate in this file.`);
      applyDebug(file, { ok: true, line: pausedLine, locals: model.units[index]?.label || "", message: note });
      return;
    }
    if (extra) {
      debugRef.current = extra.kind;
      const runtimeMessage = {
        ruby: lang === "zh" || lang === "zh-Hant" ? "Ruby 调试器已暂停。单步会用本机 Ruby 从文件开头执行到当前行。" : "Paused in the Ruby debugger. Step runs from the top of the file through the current line.",
        perl: lang === "zh" || lang === "zh-Hant" ? "Perl 调试器已暂停。单步会用本机 Perl 从文件开头执行到当前行。" : "Paused in the Perl debugger. Step runs from the top of the file through the current line.",
      };
      applyDebug(file, { ok: true, line: paused, message: runtimeMessage[extra.kind] });
      return;
    }
    debugRef.current = "";
    const editorNote = jsFile
      ? (lang === "zh" || lang === "zh-Hant" ? "启用 JavaScript 扩展后才能运行调试器" : "Enable the JavaScript extension to run its debugger")
      : shellFile
        ? (lang === "zh" || lang === "zh-Hant" ? "启用 Shell 扩展后才能运行调试器" : "Enable the Shell extension to run its debugger")
        : (lang === "zh" || lang === "zh-Hant" ? "已在编辑器中暂停。Python、JavaScript、Shell、SQL、Ruby、Perl 和 HTML 使用各自的调试器。" : "Paused in the editor. Python, JavaScript, Shell, SQL, Ruby, Perl, and HTML use their own debuggers.");
    applyDebug(file, { ok: true, line: paused, message: message || (file.endsWith(".py") ? "Paused in the editor." : editorNote) });
  }

  function ensureJsDebug() {
    if (jsDebugRef.current?.frame?.isConnected) return jsDebugRef.current;
    jsDebugRef.current?.stop?.();
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.title = "JavaScript debugger";
    frame.hidden = true;
    frame.srcdoc = JS_DEBUG_PAGE;
    frame.onload = () => { frame.dataset.ready = "1"; };
    document.body.appendChild(frame);
    const pending = new Map();
    const onMessage = (event) => {
      if (event.source !== frame.contentWindow) return;
      const data = event.data || {};
      if (data.type !== "studio-debug-result") return;
      const resolve = pending.get(data.id);
      if (!resolve) return;
      pending.delete(data.id);
      resolve(data);
    };
    window.addEventListener("message", onMessage);
    const session = {
      frame,
      run(code, mode = "run") {
        const id = Math.random().toString(36).slice(2);
        return new Promise((resolve) => {
          pending.set(id, resolve);
          const send = () => frame.contentWindow?.postMessage({ type: "studio-debug", id, code, mode }, "*");
          if (frame.dataset.ready === "1") send();
          else frame.addEventListener("load", () => { frame.dataset.ready = "1"; send(); }, { once: true });
          setTimeout(() => {
            if (!pending.has(id)) return;
            pending.delete(id);
            resolve({ error: "The JavaScript debugger did not answer.", locals: "", output: "" });
          }, 2000);
        });
      },
      stop() {
        window.removeEventListener("message", onMessage);
        frame.remove();
      },
    };
    jsDebugRef.current = session;
    return session;
  }

  function openHtmlDebug(source) {
    htmlDebugRef.current?.stop?.();
    const frame = document.createElement("iframe");
    frame.className = "plugin-frame";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.title = "HTML debugger";
    frame.srcdoc = htmlDebugDocument(source);
    frame.onload = () => { frame.dataset.ready = "1"; };
    const pending = new Map();
    const onMessage = (event) => {
      if (event.source !== frame.contentWindow) return;
      const data = event.data || {};
      if (data.type !== "studio-html-result") return;
      const resolve = pending.get(data.id);
      if (!resolve) return;
      pending.delete(data.id);
      resolve(data);
    };
    window.addEventListener("message", onMessage);
    const session = {
      frame,
      units: htmlScriptUnits(source),
      index: 0,
      run(code) {
        const id = Math.random().toString(36).slice(2);
        return new Promise((resolve) => {
          pending.set(id, resolve);
          const send = () => frame.contentWindow?.postMessage({ type: "studio-html", id, code }, "*");
          if (frame.dataset.ready === "1") send();
          else frame.addEventListener("load", () => { frame.dataset.ready = "1"; send(); }, { once: true });
          setTimeout(() => {
            if (!pending.has(id)) return;
            pending.delete(id);
            resolve({ error: "The HTML debugger did not answer.", value: "" });
          }, 2000);
        });
      },
      stop() {
        window.removeEventListener("message", onMessage);
        frame.remove();
      },
    };
    htmlDebugRef.current = session;
    return session;
  }

  async function runInterpreted(bin, source) {
    const root = diskRootRef.current || previewRootRef.current || await ensureWorkspace();
    if (!root) return { error: lang === "zh" || lang === "zh-Hant" ? "先打开一个文件夹，调试器才能执行" : "Open a folder before this debugger can run", locals: "", output: "" };
    const payload = btoa(unescape(encodeURIComponent(String(source || "").slice(0, 50000))));
    const script = `import base64,subprocess\nsource=base64.b64decode('${payload}').decode()\nprint('@@RUN@@')\ntry:\n    print(subprocess.check_output(['${bin}','-e',source], stderr=subprocess.STDOUT, text=True))\nexcept subprocess.CalledProcessError as exc:\n    print(exc.output or '')\n    print('@@ERR@@')\n`;
    const result = await hostCall("/api/exec", { root, session: "lang-debug", command: `python3 -c ${shellQuote(script)}` });
    await hostCall("/api/exec", { action: "close", root, session: "lang-debug" });
    const body = markedBlock(result.output, "@@RUN@@");
    const failed = body.includes("@@ERR@@");
    return { error: failed ? (body.replace("@@ERR@@", "").trim() || "The debugger stopped on this line") : "", locals: "", output: body.replace("@@ERR@@", "").trim() };
  }

  async function evalLineWatch(kind, expression) {
    if (kind === "js") {
      const result = await ensureJsDebug().run(expression, "eval");
      return result.error || result.value || "undefined";
    }
    if (kind === "html") {
      const session = htmlDebugRef.current;
      if (!session?.run) return "—";
      const result = await session.run(expression);
      return result.error || result.value || "undefined";
    }
    if (kind === "json" || kind === "yaml" || kind === "css") {
      return dataWatch(dataDebugRef.current, debugAt?.line || 1, expression);
    }
    if (kind === "sql") {
      const session = sqlDebugRef.current;
      if (!session?.exec) return "—";
      const query = /^(select|pragma|with)\b/i.test(expression) ? expression : `SELECT (${expression})`;
      try {
        return session.exec(query) || "—";
      } catch (error) {
        return error?.message || "—";
      }
    }
    if (kind === "ruby" || kind === "perl") {
      const lines = String(filesRef.current[debugAt?.path] || "").replace(/\r\n/g, "\n").split("\n");
      const source = lines.slice(0, Math.max(1, debugAt?.line || 1)).join("\n");
      const wrapped = kind === "ruby" ? `${source}\np(${expression})` : `${source}\nprint(${expression})`;
      const result = await runRuntimeLine(kind, expression, wrapped);
      return result.error || result.output || "—";
    }
    const root = diskRootRef.current || previewRootRef.current;
    if (!root) return "—";
    const result = await hostCall("/api/exec", { root, session: "shell-debug", command: expression });
    return String(result.output || result.message || "—").trim().slice(0, 180) || "—";
  }

  async function runRuntimeLine(kind, lineText, source) {
    if (kind === "js") return ensureJsDebug().run(lineText);
    if (kind === "html") return { error: "", locals: "", output: lang === "zh" || lang === "zh-Hant" ? "HTML 已在页面沙箱中打开" : "HTML is open in the page sandbox." };
    if (kind === "sql") {
      try {
        if (!sqlDebugRef.current) sqlDebugRef.current = await createSqlSession();
        return { error: "", locals: "", output: sqlDebugRef.current.exec(lineText) };
      } catch (error) {
        return { error: error?.message || "SQL failed", locals: "", output: "" };
      }
    }
    if (kind === "ruby" || kind === "perl") return runInterpreted(kind === "ruby" ? "ruby" : "perl", source);
    const root = diskRootRef.current || await ensureWorkspace();
    if (!root) return { error: lang === "zh" || lang === "zh-Hant" ? "先打开一个文件夹，Shell 才能执行" : "Open a folder before the shell debugger can run", locals: "", output: "" };
    const result = await hostCall("/api/exec", { root, session: "shell-debug", command: lineText });
    return { error: result.ok ? "" : (result.message || ""), locals: "", output: result.output || result.message || "" };
  }

  async function exitStudio() {
    const root = diskRootRef.current;
    if (debugRef.current && !LINE_DEBUG.has(debugRef.current)) {
      await hostCall("/api/debug", { action: "stop", session: debugRef.current });
    }
    if (debugRef.current === "shell" && (root || previewRootRef.current)) {
      await hostCall("/api/exec", { action: "close", root: root || previewRootRef.current, session: "shell-debug" });
    }
    if (debugRef.current === "ruby" || debugRef.current === "perl") {
      const debugRoot = root || previewRootRef.current;
      if (debugRoot) await hostCall("/api/exec", { action: "close", root: debugRoot, session: "lang-debug" });
    }
    sqlDebugRef.current?.close?.();
    sqlDebugRef.current = null;
    htmlDebugRef.current?.stop?.();
    htmlDebugRef.current = null;
    dataDebugRef.current = null;
    jsDebugRef.current?.stop?.();
    jsDebugRef.current = null;
    debugRef.current = "";
    setDebugAt(null);
    if (root) {
      for (const tab of terminals) {
        await hostCall("/api/exec", { action: "close", root, session: tab.id });
      }
    }
    setTerminals([]);
    setTermActive("");
    setTermOpen(false);
    setWindowMode("closed");
  }

  async function runProjectTask(task) {
    const root = diskRootRef.current || previewRootRef.current;
    if (!root) {
      setTaskNote(lang === "zh" || lang === "zh-Hant" ? "先打开一个文件夹，才能运行任务。" : "Open a folder before running a task.");
      setBottomTab("tasks");
      setBottomFold(false);
      return;
    }
    const shellTokens = [task.command, ...(task.args || [])].map((token) => String(token || "").trim()).filter(Boolean);
    const shellText = shellTokens.join(" ");
    const shellOk = shellTokens.length > 0 && shellText.length <= 4000 && !shellText.includes("\0");
    const npmScript = String(task.script || task.label || "");
    const command = task.kind === "npm" && /^[A-Za-z0-9:_-]{1,40}$/.test(npmScript)
      ? `npm run ${npmScript} --silent`
      : task.kind === "python"
        ? `python3 ${shellQuote(task.path)}`
        : task.kind === "shell" && shellOk
          ? shellText
          : "";
    if (!command) {
      setTaskNote(lang === "zh" || lang === "zh-Hant" ? "这个任务命令不能在这里运行。" : "This task command cannot run here.");
      return;
    }
    setTaskNote(lang === "zh" || lang === "zh-Hant" ? `正在运行 ${task.label}` : `Running ${task.label}`);
    const result = await hostCall("/api/exec", { root, session: "task-run", command });
    await hostCall("/api/exec", { action: "close", root, session: "task-run" });
    const full = String(result.output || result.message || "");
    const matched = matchDiagnostics(full, task.matcher, filesRef.current);
    setTaskProblems(matched.map((item) => ({ id: `task:${item.path}:${item.line}:${item.message}`, path: item.path, line: item.line, message: item.message })));
    const output = full.split("\n").map((line) => line.trim()).filter(Boolean).slice(-3).join(" ");
    setTaskNote(output.slice(0, 180) || (result.ok ? "Done" : "The task did not return output"));
  }

  async function attachLocalTooling(item) {
    if (item?.id) extensionHostRef.current.activate(item.id);
    const path = active && filesRef.current[active] != null ? active : "";
    if (path) extensionHostRef.current.activateForPath(path);
    const language = lspLanguage(path);
    const root = diskRootRef.current || previewRootRef.current || "";
    const chinese = lang === "zh" || lang === "zh-Hant";
    let synced = { ok: false, engine: "" };
    if (language && root) {
      const opened = {};
      Object.entries(filesRef.current).forEach(([file, text]) => {
        if (lspLanguage(file) === language) opened[file] = String(text || "");
      });
      synced = await hostCall("/api/lsp", { action: "sync", language, root, path, files: opened, text: String(filesRef.current[path] || "") });
      if (!synced.ok) {
        const problems = languageProblems(path, filesRef.current[path]);
        setLspEngine("text");
        setLspCovered([path]);
        setLspProblems(problems.map((entry) => ({ id: `lsp:${path}:${entry.line}:${entry.message}`, path, line: entry.line, message: entry.message })));
        setLspHover(languageHover(path, filesRef.current[path], cursorPos.ln, cursorPos.col));
      } else setLspEngine(synced.engine || "text");
    }
    const workspace = root ? await hostCall("/api/workspace", { root, host: sshHost.trim(), start: true }) : { ok: false, target: "local", message: "" };
    const listed = (Array.isArray(workspace.files) ? workspace.files : []).filter((item) => typeof item === "string" && item && !item.includes("..") && !item.startsWith("/")).slice(0, 24);
    setRemoteFiles(workspace.target === "ssh" ? listed : []);
    const owner = path ? extensionHostRef.current.debuggerOwner(path) : null;
    const engine = engineLabel(synced?.engine || lspEngine, chinese);
    const place = workspace.target === "ssh" && workspace.host
      ? (chinese ? `工作区通过 ${workspace.host} 的 SSH 打开${workspace.remote ? `，文件来自 ${workspace.remote}` : ""}` : `Workspace is open through SSH on ${workspace.host}${workspace.remote ? `, files from ${workspace.remote}` : ""}`)
      : workspace.target === "devcontainer" && workspace.container
        ? (workspace.started
          ? (chinese ? `已为本文件夹启动开发容器 ${workspace.container}` : `Started dev container ${workspace.container} for this folder`)
          : (chinese ? `工作区在开发容器 ${workspace.container} 里` : `Workspace is dev container ${workspace.container}`))
        : (chinese ? "工作区在这台电脑的文件夹里" : "Workspace is the folder on this computer");
    const remoteNote = workspace.target === "ssh"
      ? (chinese ? "语言服务和调试仍在本机。" : "Language service and debugging stay on this computer.")
      : workspace.target === "devcontainer"
        ? (chinese ? "容器只属于这个文件夹。" : "The container belongs to this folder.")
        : workspace.devcontainer
          ? (chinese ? "这个文件夹的开发容器没有启动，所以仍使用本机文件夹。" : "This folder's dev container did not start, so the folder stays on this computer.")
          : "";
    return chinese
      ? `${place}。语言服务 ${engine}，调试${owner ? `（${owner.type}）` : ""}由本机 IDE 接管。${remoteNote}`
      : `${place}. ${engine} and debugging${owner ? ` (${owner.type})` : ""} run on the local IDE. ${remoteNote}`;
  }

  async function runLocalPlugin(item) {
    const entry = item?.entry;
    if (!entry || !/^[\w.+-]{1,120}$/.test(entry.folder) || !/^[\w./-]{1,80}$/.test(entry.file) || entry.file.includes("..")) return;
    const home = entry.home === "cursor" ? ".cursor/extensions" : ".vscode/extensions";
    const script = [
      "import os, base64",
      `home = os.path.expanduser('~/${home}')`,
      `folder = ${JSON.stringify(entry.folder)}`,
      `rel = ${JSON.stringify(entry.file)}`,
      "root = os.path.realpath(home)",
      "path = os.path.realpath(os.path.join(root, folder, rel))",
      "print('@@JS@@')",
      "if not path.startswith(root + os.sep):",
      " print('blocked')",
      " raise SystemExit",
      "if (not os.path.isfile(path)",
      " or os.path.getsize(path) > 12000):",
      " print('large')",
      " raise SystemExit",
      "blob = base64.b64encode(open(path, 'rb').read()).decode()",
      "step = 0",
      "while step < len(blob):",
      " print(blob[step:step + 60])",
      " step += 60",
    ].join("\n");
    const session = `ext-entry-${Math.random().toString(36).slice(2, 8)}`;
    setLocalRun({ id: item.id, note: lang === "zh" || lang === "zh-Hant" ? "正在页内启动…" : "Starting in the page…", commands: [] });
    const wrote = await hostCall("/api/write", { root: "/tmp", path: "skill-studio-ext-entry.py", text: script });
    const result = wrote.ok ? await hostCall("/api/exec", { root: "/tmp", session, command: "python3 skill-studio-ext-entry.py" }) : { output: "" };
    await hostCall("/api/exec", { action: "close", root: "/tmp", session });
    const raw = String(result.output || "");
    const body = raw.split("@@JS@@")[1] || "";
    const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines[0] === "large" || lines[0] === "blocked" || !lines.length) {
      const attached = await attachLocalTooling(item);
      setLocalRun({ id: item.id, note: attached, commands: [] });
      return;
    }
    let code = "";
    try {
      code = atob(lines.join(""));
    } catch {
      setLocalRun({ id: item.id, note: lang === "zh" || lang === "zh-Hant" ? "入口无法读取。" : "The entry could not be read.", commands: [] });
      return;
    }
    localSandboxRef.current?.stop();
    const commands = [];
    const sessionBox = startExtensionSandbox(code, {
      onRegister: (kind, info) => {
        extensionHostRef.current.adopt(kind, info);
        if (kind === "language" && info && Array.isArray(info.extensions)) {
          setLocalLangs((list) => [...list, { owner: item.name, id: String(info.id || item.name), extensions: info.extensions.filter((ext) => /^\.[A-Za-z0-9]+$/.test(ext)) }]);
        }
        if (kind === "command" && typeof info === "string") {
          commands.push(info);
          setLocalRun({ id: item.id, note: lang === "zh" || lang === "zh-Hant" ? "入口已在页面沙箱里运行。" : "The entry is running in the page sandbox.", commands: [...commands] });
        }
      },
      onNotice: (message) => setLocalRun({ id: item.id, note: message, commands: [...commands] }),
    });
    localSandboxRef.current = sessionBox;
    const done = await sessionBox.done;
    const attached = await attachLocalTooling(item);
    setLocalRun({ id: item.id, note: `${done.message} ${attached}`, commands: [...commands] });
  }

  async function advanceSql(mode) {
    const session = sqlDebugRef.current;
    if (!session?.units || !debugAt) return;
    const stops = new Set(breaks[debugAt.path] || []);
    let output = "";
    let error = "";
    let guard = 0;
    let ranLine = debugAt.line;
    while (session.index < session.units.length && guard < 40) {
      const unit = session.units[session.index];
      if (mode === "continue" && guard > 0 && sqlUnitHit(unit, stops) && conditionPasses(debugAt.path, unit.line, output)) break;
      if (mode === "step" && guard > 0) break;
      try {
        output = session.exec(unit.text);
        error = "";
      } catch (err) {
        output = "";
        error = err?.message || "SQL failed";
      }
      ranLine = unit.line;
      session.index += 1;
      guard += 1;
      if (error) break;
    }
    const next = session.units[session.index];
    if (error || !next) {
      setDebugAt({ ...debugAt, line: ranLine, locals: output, output, stack: pausedStack(debugAt.path, ranLine), message: error || "SQL debug finished" });
      setCursorPos({ ln: ranLine, col: 1 });
      if (!error) setStatus("SQL debug finished");
      return;
    }
    setDebugAt({ ...debugAt, line: next.line, locals: output, output, stack: pausedStack(debugAt.path, next.line), message: mode === "continue" ? `Paused at breakpoint ${next.line}` : "Paused" });
    setCursorPos({ ln: next.line, col: 1 });
  }

  async function advanceHtml(mode) {
    const session = htmlDebugRef.current;
    if (!session?.units || !debugAt) return;
    const stops = new Set(breaks[debugAt.path] || []);
    let output = "";
    let error = "";
    let guard = 0;
    let ranLine = debugAt.line;
    while (session.index < session.units.length && guard < 40) {
      const unit = session.units[session.index];
      if (mode === "continue" && guard > 0 && stops.has(unit.line) && conditionPasses(debugAt.path, unit.line, output)) break;
      if (mode === "step" && guard > 0) break;
      const ran = await session.run(unit.text);
      output = ran.value || "";
      error = ran.error || "";
      ranLine = unit.line;
      session.index += 1;
      guard += 1;
      if (error) break;
    }
    const next = session.units[session.index];
    if (error || !next) {
      setDebugAt({ ...debugAt, line: ranLine, locals: output, output, stack: pausedStack(debugAt.path, ranLine), message: error || "HTML debug finished" });
      setCursorPos({ ln: ranLine, col: 1 });
      if (!error) setStatus("HTML debug finished");
      return;
    }
    setDebugAt({ ...debugAt, line: next.line, locals: output, output, stack: pausedStack(debugAt.path, next.line), message: mode === "continue" ? `Paused at breakpoint ${next.line}` : "Paused" });
    setCursorPos({ ln: next.line, col: 1 });
  }

  function advanceData(mode) {
    const session = dataDebugRef.current;
    if (!session || !debugAt) return;
    if (session.error || !session.units?.length) {
      setDebugAt(null);
      setStatus(session.error || `${runtimeFor(debugAt.path)?.label || "Data"} debug finished`);
      return;
    }
    const stops = new Set(breaks[debugAt.path] || []);
    const startLine = debugAt.line;
    let index = session.index;
    let guard = 0;
    while (index < session.units.length && guard < 80) {
      const upcoming = session.units[index + 1];
      if (!upcoming) {
        index += 1;
        break;
      }
      if (mode === "step" || (stops.has(upcoming.line) && upcoming.line !== startLine && conditionPasses(debugAt.path, upcoming.line, session.units[index]?.label || ""))) {
        index += 1;
        break;
      }
      index += 1;
      guard += 1;
    }
    session.index = index;
    const next = session.units[index];
    if (!next) {
      const last = session.units[session.units.length - 1];
      setDebugAt({ ...debugAt, line: last?.line || debugAt.line, locals: last?.label || "", output: last?.label || "", stack: pausedStack(debugAt.path, last?.line || debugAt.line), message: `${runtimeFor(debugAt.path)?.label || "Data"} debug finished` });
      setCursorPos({ ln: last?.line || debugAt.line, col: 1 });
      setStatus(`${runtimeFor(debugAt.path)?.label || "Data"} debug finished`);
      return;
    }
    setDebugAt({ ...debugAt, line: next.line, locals: next.label, output: next.label, stack: pausedStack(debugAt.path, next.line), message: mode === "continue" ? `Paused at breakpoint ${next.line}` : "Paused" });
    setCursorPos({ ln: next.line, col: 1 });
  }

  async function stepDebug() {
    if (!debugAt) return;
    if (debugRef.current === "sql" && sqlDebugRef.current?.units) {
      await advanceSql("step");
      return;
    }
    if (debugRef.current === "html" && htmlDebugRef.current?.units) {
      await advanceHtml("step");
      return;
    }
    if ((debugRef.current === "json" || debugRef.current === "yaml" || debugRef.current === "css") && dataDebugRef.current) {
      advanceData("step");
      return;
    }
    if (debugRef.current && !LINE_DEBUG.has(debugRef.current)) {
      const result = await hostCall("/api/debug", { action: "step", session: debugRef.current });
      applyDebug(debugAt.path, result);
      return;
    }
    if (LINE_DEBUG.has(debugRef.current)) {
      const kind = debugRef.current;
      const lines = String(filesRef.current[debugAt.path] || "").replace(/\r\n/g, "\n").split("\n");
      const line = nextRunnable(lines, debugAt.line - 1, kind);
      if (!line) {
        setDebugAt(null);
        setStatus(`${runtimeFor(debugAt.path)?.label || kind} debug finished`);
        return;
      }
      const ran = await runRuntimeLine(kind, lines[line - 1], lines.slice(0, line).join("\n"));
      const next = nextRunnable(lines, line, kind);
      if (ran.error || !next) {
        setDebugAt({ ...debugAt, line, total: lines.length, locals: ran.locals || "", output: ran.output || "", stack: ran.stack || pausedStack(debugAt.path, line), message: ran.error || (next ? "" : `${runtimeFor(debugAt.path)?.label || kind} debug finished`) });
        setCursorPos({ ln: line, col: 1 });
        if (!ran.error && !next) setStatus(`${runtimeFor(debugAt.path)?.label || kind} debug finished`);
        return;
      }
      setDebugAt({ ...debugAt, line: next, total: lines.length, locals: ran.locals || "", output: ran.output || "", stack: ran.stack || pausedStack(debugAt.path, next), message: debugAt.message });
      setCursorPos({ ln: next, col: 1 });
      return;
    }
    const next = debugAt.line + 1;
    if (next > debugAt.total) {
      setDebugAt(null);
      setStatus("Debug finished");
      return;
    }
    setDebugAt({ ...debugAt, line: next, message: "Paused in the editor." });
    setCursorPos({ ln: next, col: 1 });
  }

  async function continueDebug() {
    if (!debugAt) return;
    if (debugRef.current === "sql" && sqlDebugRef.current?.units) {
      await advanceSql("continue");
      return;
    }
    if (debugRef.current === "html" && htmlDebugRef.current?.units) {
      await advanceHtml("continue");
      return;
    }
    if ((debugRef.current === "json" || debugRef.current === "yaml" || debugRef.current === "css") && dataDebugRef.current) {
      advanceData("continue");
      return;
    }
    if (debugRef.current && !LINE_DEBUG.has(debugRef.current)) {
      const result = await hostCall("/api/debug", { action: "continue", session: debugRef.current });
      applyDebug(debugAt.path, result);
      return;
    }
    if (LINE_DEBUG.has(debugRef.current)) {
      const kind = debugRef.current;
      const lines = String(filesRef.current[debugAt.path] || "").replace(/\r\n/g, "\n").split("\n");
      const stops = new Set(breaks[debugAt.path] || []);
      let cursor = debugAt.line;
      let last = { locals: "", output: "", error: "" };
      for (let guard = 0; guard < 40; guard += 1) {
        const line = nextRunnable(lines, cursor - 1, kind);
        if (!line) break;
        if (stops.has(line) && line !== debugAt.line) {
          if (!conditionPasses(debugAt.path, line, last.locals)) {
            cursor = line + 1;
            continue;
          }
          setDebugAt({ ...debugAt, line, total: lines.length, locals: last.locals, output: last.output, stack: last.stack || pausedStack(debugAt.path, line), message: lang === "zh" || lang === "zh-Hant" ? `停在断点 ${line}` : `Paused at breakpoint ${line}` });
          setCursorPos({ ln: line, col: 1 });
          return;
        }
        last = await runRuntimeLine(kind, lines[line - 1], lines.slice(0, line).join("\n"));
        cursor = line + 1;
        if (last.error) {
          setDebugAt({ ...debugAt, line, total: lines.length, locals: last.locals || "", output: last.output || "", stack: last.stack || pausedStack(debugAt.path, line), message: last.error });
          setCursorPos({ ln: line, col: 1 });
          return;
        }
      }
      setDebugAt(null);
      setStatus(`${runtimeFor(debugAt.path)?.label || kind} debug finished`);
      return;
    }
    const next = (breaks[debugAt.path] || []).find((item) => item > debugAt.line);
    if (!next) {
      setDebugAt(null);
      setStatus("Debug finished");
      return;
    }
    setDebugAt({ ...debugAt, line: next, message: "Paused in the editor." });
    setCursorPos({ ln: next, col: 1 });
  }

  async function stopDebug() {
    if (debugRef.current && !LINE_DEBUG.has(debugRef.current)) await hostCall("/api/debug", { action: "stop", session: debugRef.current });
    if ((debugRef.current === "shell" || debugRef.current === "ruby" || debugRef.current === "perl") && (diskRootRef.current || previewRootRef.current)) {
      await hostCall("/api/exec", { action: "close", root: diskRootRef.current || previewRootRef.current, session: debugRef.current === "shell" ? "shell-debug" : "lang-debug" });
    }
    sqlDebugRef.current?.close?.();
    sqlDebugRef.current = null;
    htmlDebugRef.current?.stop?.();
    htmlDebugRef.current = null;
    dataDebugRef.current = null;
    jsDebugRef.current?.stop?.();
    jsDebugRef.current = null;
    debugRef.current = "";
    setDebugAt(null);
    setStatus("Debug stopped");
  }

  async function recordCommit() {
    const root = await ensureWorkspace();
    if (!root) return;
    if (diskRootRef.current) await persistPaths(Object.keys(dirty).filter((path) => dirty[path]));
    else await ensureRepo(root);
    let paths = Object.keys(dirty).filter((path) => dirty[path]);
    if (!paths.length) {
      const status = await hostCall("/api/git", { root, action: "status" });
      paths = porcelainPaths(status.message || "");
    }
    if (!paths.length) {
      setStatus("Nothing to commit");
      return;
    }
    const message = commitMessage.trim() || `Update ${paths.length} file${paths.length === 1 ? "" : "s"}`;
    const quoted = paths.map((item) => shellQuote(item)).join(" ");
    const command = `git add -- ${quoted} && git -c user.email=skill-studio@localhost -c user.name='Skill Studio' commit -m ${shellQuote(message)}`;
    const result = await hostCall("/api/exec", { root, session: "git-commit", command });
    await hostCall("/api/exec", { action: "close", root, session: "git-commit" });
    const output = String(result.output || "");
    const committed = !/fatal:|nothing to commit|error:/i.test(output);
    setStatus((output.split("\n").map((line) => line.trim()).filter(Boolean).at(-1) || (committed ? "Committed" : "Commit failed")).slice(0, 240));
    if (!committed) return;
    setCommitMessage("");
    setLocalCommits((list) => [{ id: uid(), at: clock(), paths }, ...list].slice(0, 8));
    setDirty({});
    const diff = await hostCall("/api/git", { root, action: "diff" });
    const history = await readGitHistory(root);
    setGitView(gitSnapshot(diff, history));
  }

  async function readGitHistory(root) {
    const script = "import subprocess\ndef run(args):\n    try:\n        return subprocess.check_output(args, stderr=subprocess.STDOUT, text=True)\n    except Exception:\n        return ''\nprint('@@GIT@@')\nprint('@@BRANCH@@')\nprint(run(['git','rev-parse','--abbrev-ref','HEAD']).strip())\nprint('@@LOG@@')\nprint(run(['git','log','-8','--oneline']).strip())\nprint('@@BRANCHES@@')\nprint(run(['git','branch','--list']).strip())\nprint('@@GRAPH@@')\nprint(run(['git','log','-12','--graph','--oneline','--decorate','--all']).strip())\n";
    const result = await hostCall("/api/exec", { root, session: "git-history", command: `python3 -c ${shellQuote(script)}` });
    await hostCall("/api/exec", { action: "close", root, session: "git-history" });
    const body = markedBlock(result.output, "@@GIT@@");
    const piece = (mark, next) => {
      const lines = body.split("\n");
      const start = lines.findIndex((line) => line.trim() === mark);
      if (start < 0) return "";
      const end = lines.findIndex((line, index) => index > start && next.includes(line.trim()));
      return lines.slice(start + 1, end < 0 ? lines.length : end).join("\n").trim();
    };
    const branch = piece("@@BRANCH@@", ["@@LOG@@"]).split("\n").pop()?.trim() || "";
    const log = piece("@@LOG@@", ["@@BRANCHES@@"]);
    const graph = piece("@@GRAPH@@", []);
    const branches = piece("@@BRANCHES@@", ["@@GRAPH@@"]).split("\n").flatMap((line) => {
      const current = line.trim().startsWith("*");
      const name = line.replace(/^\*\s*/, "").trim();
      if (!/^[\w./-]+$/.test(name)) return [];
      return [{ name, current }];
    });
    return { branch: /^(HEAD|main|master|[\w./-]+)$/.test(branch) ? branch : "", log, graph, branches };
  }

  async function showCommit(hash) {
    if (!/^[0-9a-f]{4,40}$/.test(hash)) return;
    const root = diskRootRef.current || previewRootRef.current;
    if (!root) return;
    const script = `import subprocess\ndef run(args):\n    try:\n        return subprocess.check_output(args, stderr=subprocess.STDOUT, text=True)\n    except Exception:\n        return ''\nprint('@@SHOW@@')\nprint(run(['git','show','--stat','--format=%h %s','-1','${hash}']).strip())\n`;
    const result = await hostCall("/api/exec", { root, session: "git-show", command: `python3 -c ${shellQuote(script)}` });
    await hostCall("/api/exec", { action: "close", root, session: "git-show" });
    setGitView((current) => ({ ...current, commitStat: markedBlock(result.output, "@@SHOW@@").slice(0, 2000) }));
  }

  async function gitBranchAction(name, action) {
    if ((action !== "checkout" && action !== "merge" && action !== "rebase") || !/^[\w./-]+$/.test(name)) return;
    if (!(gitView.branches || []).some((item) => item.name === name && !item.current)) return;
    const root = diskRootRef.current || previewRootRef.current || await ensureWorkspace();
    if (!root) return;
    const args = action === "merge" ? `['git','merge','--no-edit','--','${name}']` : action === "rebase" ? `['git','rebase','--','${name}']` : `['git','checkout','--','${name}']`;
    const script = `import subprocess\ndef run(args):\n    try:\n        return subprocess.check_output(args, stderr=subprocess.STDOUT, text=True)\n    except subprocess.CalledProcessError as exc:\n        return exc.output or str(exc)\nprint('@@GIT@@')\nprint(run(${args}).strip())\n`;
    const result = await hostCall("/api/exec", { root, session: "git-branch", command: `python3 -c ${shellQuote(script)}` });
    await hostCall("/api/exec", { action: "close", root, session: "git-branch" });
    const output = markedBlock(result.output, "@@GIT@@");
    const diff = await hostCall("/api/git", { root, action: "diff" });
    const history = await readGitHistory(root);
    setGitView(gitSnapshot(diff, history));
    if ((action === "checkout" || action === "rebase") && diskRootRef.current) await openDiskProject(diskRootRef.current);
    const failed = /error|conflict|fatal/i.test(output);
    const done = action === "merge"
      ? (lang === "zh" || lang === "zh-Hant" ? `已把 ${name} 合并到当前分支` : `Merged ${name} into the current branch`)
      : action === "rebase"
        ? (lang === "zh" || lang === "zh-Hant" ? `已把当前分支变基到 ${name}` : `Rebased the current branch onto ${name}`)
        : (lang === "zh" || lang === "zh-Hant" ? `已检出 ${name}` : `Checked out ${name}`);
    setStatus(failed ? (output.split("\n").find((line) => line.trim()) || done) : done);
  }

  function runPluginCommand(commandId) {
    if (window.parent === window) return;
    const root = diskRootRef.current || previewRootRef.current || "";
    window.parent.postMessage({ type: "skill-studio-run-command", id: commandId, root, path: active || "" }, "*");
  }

  async function requestEmbed(view) {
    const id = String(view?.id || "");
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/.test(id)) return;
    setPageView(view);
    if (window.parent !== window) {
      window.parent.postMessage({ type: "skill-studio-embed-view", id }, "*");
      return;
    }
    const extensionId = String(view?.extensionId || "");
    const hosted = /^[\w.-]{1,80}$/.test(extensionId) ? await hostCall("/api/plugin-page", { id: extensionId }) : { ok: false };
    const page = hostedPluginPage(hosted.page);
    const nodes = [];
    for (const block of Array.isArray(view?.welcome) ? view.welcome : []) {
      for (const line of String(block).split("\n")) {
        const label = line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim().slice(0, 180);
        if (!label || nodes.length >= 24) continue;
        nodes.push({ label, depth: 0 });
      }
    }
    if (!page) {
      Object.keys(filesRef.current).filter((file) => typeof filesRef.current[file] === "string" && !String(filesRef.current[file]).startsWith("data:")).sort().slice(0, 24).forEach((file) => {
        nodes.push({ label: file, path: file, depth: 0 });
      });
    }
    setPluginSurface({
      id,
      name: String(view?.name || id).slice(0, 80),
      extensionName: String(view?.extensionName || "").slice(0, 80),
      kind: page ? "webview" : "tree",
      nodes: page ? [] : nodes,
      html: "",
      page,
    });
    setStatus(page
      ? (lang === "zh" || lang === "zh-Hant" ? "扩展页面由本页承载。" : "This page is hosting the extension view.")
      : (lang === "zh" || lang === "zh-Hant" ? "扩展没有单独网页，视图内容显示在编辑区。" : "This extension has no separate page. Its view is shown in the editor."));
  }

  async function openRemoteFile(rel) {
    const root = diskRootRef.current || previewRootRef.current || "";
    const file = String(rel || "");
    if (!root || !sshHost.trim() || !file || file.includes("..") || file.startsWith("/")) return;
    const result = await hostCall("/api/workspace", { root, action: "read", host: sshHost.trim(), path: file });
    if (!result.ok || typeof result.text !== "string" || !result.text) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "SSH 上的这个文件没有读到。" : "That file could not be read over SSH.");
      return;
    }
    updateFiles({ ...filesRef.current, [file]: result.text });
    setDirty((map) => ({ ...map, [file]: false }));
    setPluginSurface(null);
    openFile(file);
    setStatus(lang === "zh" || lang === "zh-Hant" ? `已从 ${sshHost.trim()} 读取 ${file}` : `Read ${file} from ${sshHost.trim()}`);
  }

  function openSurfaceNode(node) {
    if (node?.command) {
      runPluginCommand(node.command);
      return;
    }
    const file = String(node?.path || "");
    if (!file || filesRef.current[file] == null) return;
    if (window.parent === window) setPluginSurface(null);
    openFile(file);
    const line = Math.max(1, Number(node.line) || 1);
    setEditing(true);
    setCursorPos({ ln: line, col: 1 });
    placeCaret(line, 1);
  }

  function releaseEmbed(view) {
    const id = String(view?.id || "");
    if (window.parent === window || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/.test(id)) {
      setPageView(null);
      setPluginSurface(null);
      return;
    }
    window.parent.postMessage({ type: "skill-studio-release-view", id }, "*");
  }

  function requestInstall(extensionId) {
    const id = String(extensionId || "");
    if (window.parent === window || installingId || !/^[A-Za-z0-9][A-Za-z0-9-]{0,50}\.[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(id)) return;
    setInstallingId(id);
    setStatus(lang === "zh" || lang === "zh-Hant" ? `正在让 VS Code 安装并启用 ${id}` : `Asking VS Code to install and enable ${id}`);
    window.parent.postMessage({ type: "skill-studio-install-extension", id }, "*");
  }

  async function searchMarket() {
    const query = extQuery.trim();
    if (query.length < 2 || marketBusy) return;
    setMarketBusy(true);
    try {
      const result = await hostCall("/api/marketplace-search", { query });
      if (!result.ok) throw new Error(result.message || "VS Code Marketplace search failed");
      setMarketHits((Array.isArray(result.extensions) ? result.extensions : []).flatMap((item) => {
        const namespace = String(item?.namespace || "");
        const name = String(item?.name || "");
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,50}$/.test(namespace) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,50}$/.test(name)) return [];
        return [{ namespace, name, displayName: String(item.displayName || name).slice(0, 80), description: String(item.description || "").slice(0, 180), version: String(item.version || "").slice(0, 40) }];
      }).slice(0, 20));
    } catch (error) {
      setMarketHits([]);
      setStatus(error?.message || (lang === "zh" || lang === "zh-Hant" ? "VS Code 市场搜索失败" : "VS Code Marketplace search failed"));
    } finally {
      setMarketBusy(false);
    }
  }

  async function addMarketExtension(hit) {
    if (marketBusy) return;
    setMarketBusy(true);
    try {
      const loaded = await installFromOpenVsx(hit.namespace, hit.name);
      if (!loaded.plugin) return;
      marketFrameRef.current.get(loaded.plugin.id)?.stop();
      marketFrameRef.current.delete(loaded.plugin.id);
      marketCodeRef.current.set(loaded.plugin.id, loaded.entryCode || "");
      setExtensions((list) => (list.some((entry) => entry.id === loaded.plugin.id) ? list.map((entry) => entry.id === loaded.plugin.id ? { ...loaded.plugin, on: true, installed: true } : entry) : [...list, loaded.plugin]));
      setStatus(loaded.entryCode
        ? (lang === "zh" || lang === "zh-Hant" ? `已下载 ${loaded.plugin.name}，入口在页面沙箱里运行` : `Downloaded ${loaded.plugin.name}. Its entry runs in the page sandbox.`)
        : (lang === "zh" || lang === "zh-Hant" ? `已下载 ${loaded.plugin.name} 的清单。包里没有可在页面运行的入口脚本。` : `Downloaded the manifest for ${loaded.plugin.name}. The package has no entry the page can run.`));
    } catch (error) {
      setStatus(error?.message || (lang === "zh" || lang === "zh-Hant" ? "无法下载这个扩展" : "Could not download that extension"));
    } finally {
      setMarketBusy(false);
    }
  }

  function runMarketCommand(id, command) {
    const session = marketFrameRef.current.get(id);
    if (!session) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "入口还没有在页面里启动" : "The entry has not started in the page yet");
      return;
    }
    session.run(command);
  }

  function revertEditorChange(path) {
    if (baselines[path] == null) return;
    pushUndo("revert");
    updateFiles({ ...filesRef.current, [path]: baselines[path] });
    setDirty((map) => ({ ...map, [path]: false }));
    setStatus(lang === "zh" || lang === "zh-Hant" ? `已还原 ${path}` : `Reverted ${path}`);
  }

  async function loadGitRemote(root) {
    const current = await hostCall("/api/git", { root, action: "remote" });
    setGitRemoteUrl(current.ok && current.url ? current.url : "");
    return current.ok ? (current.url || "") : "";
  }

  async function gitRemote(action) {
    const root = await ensureWorkspace();
    if (!root) return;
    if (!diskRootRef.current) await ensureRepo(root);
    const url = gitRemoteUrl.trim() || ((action === "pull" || action === "push") ? localBareRemote(root) : "");
    if (url) {
      const set = await hostCall("/api/git", { root, action: "remote", url });
      if (!set.ok) {
        setStatus(set.message || "Could not set the remote");
        return;
      }
      setGitRemoteUrl(set.url || url);
    }
    const result = await hostCall("/api/git", { root, action, token: token.trim() });
    setStatus((result.message || `${action} finished`).slice(0, 240));
    const diff = await hostCall("/api/git", { root, action: "diff" });
    const history = await readGitHistory(root);
    setGitView(gitSnapshot(diff, history));
  }

  async function gitIndex(path, mode) {
    const root = diskRootRef.current || await ensureWorkspace();
    if (!root || !path || path.split("/").includes("..")) return;
    const command = mode === "unstage" ? `git restore --staged -- ${shellQuote(path)}` : `git add -- ${shellQuote(path)}`;
    const result = await hostCall("/api/exec", { root, session: "git-index", command });
    await hostCall("/api/exec", { action: "close", root, session: "git-index" });
    if (!result.ok && result.output) setStatus(String(result.output).slice(0, 240));
    const diff = await hostCall("/api/git", { root, action: "diff" });
    const history = await readGitHistory(root);
    setGitView(gitSnapshot(diff, history));
    setStatus(mode === "unstage" ? (lang === "zh" || lang === "zh-Hant" ? `已取消暂存 ${path}` : `Unstaged ${path}`) : (lang === "zh" || lang === "zh-Hant" ? `已暂存 ${path}` : `Staged ${path}`));
  }

  async function refreshGit(root) {
    const diff = await hostCall("/api/git", { root, action: "diff" });
    const history = await readGitHistory(root);
    setGitView(gitSnapshot(diff, history));
  }

  async function gitStash(action) {
    const root = diskRootRef.current || await ensureWorkspace();
    if (!root) return;
    if (diskRootRef.current) await persistPaths(Object.keys(dirty).filter((path) => dirty[path]));
    const command = action === "pop" ? "git stash pop" : "git stash push -u -m skill-studio";
    const result = await hostCall("/api/exec", { root, session: "git-stash", command });
    await hostCall("/api/exec", { action: "close", root, session: "git-stash" });
    const output = String(result.output || "");
    if (diskRootRef.current) await openDiskProject(diskRootRef.current);
    await refreshGit(root);
    const failed = /error|fatal|conflict/i.test(output);
    const done = action === "pop"
      ? (lang === "zh" || lang === "zh-Hant" ? "已恢复贮藏" : "Restored the stash")
      : (lang === "zh" || lang === "zh-Hant" ? "已贮藏当前更改" : "Stashed the current changes");
    setStatus(failed ? (output.split("\n").find((line) => line.trim()) || done).slice(0, 240) : done);
  }

  async function stageHunk(path, index) {
    const root = diskRootRef.current || await ensureWorkspace();
    const hunk = diffHunks(gitView.worktree, path)[index];
    const patch = hunkPatch(path, hunk);
    if (!root || !patch) return;
    const wrote = await hostCall("/api/write", { root, path: ".studio-hunk.patch", text: patch });
    if (!wrote.ok) {
      setStatus(wrote.message || (lang === "zh" || lang === "zh-Hant" ? "这段差异无法写入" : "Could not write this hunk"));
      return;
    }
    const result = await hostCall("/api/exec", { root, session: "git-hunk", command: "git apply --cached -- .studio-hunk.patch; rm -f .studio-hunk.patch" });
    await hostCall("/api/exec", { action: "close", root, session: "git-hunk" });
    await refreshGit(root);
    const output = String(result.output || "");
    const failed = /error|fatal/i.test(output);
    setStatus(failed ? (output.split("\n").find((line) => line.trim()) || (lang === "zh" || lang === "zh-Hant" ? "这段差异无法暂存" : "Could not stage this hunk")).slice(0, 240) : (lang === "zh" || lang === "zh-Hant" ? `已暂存 ${path} 的一段更改` : `Staged one hunk of ${path}`));
  }

  function applyConflictChoice(path, which) {
    const previous = String(filesRef.current[path] ?? "");
    const next = resolveConflict(previous, which);
    if (next === previous) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "这个文件里没有冲突标记" : "This file has no conflict markers");
      return;
    }
    pushUndo("conflict");
    updateFiles({ ...filesRef.current, [path]: next });
    setDirty((map) => ({ ...map, [path]: true }));
    setBaselines((map) => (map[path] != null ? map : { ...map, [path]: previous }));
    openFile(path);
    setStatus(which === "ours" ? (lang === "zh" || lang === "zh-Hant" ? `保留当前 ${path}` : `Kept current ${path}`) : which === "theirs" ? (lang === "zh" || lang === "zh-Hant" ? `保留传入 ${path}` : `Kept incoming ${path}`) : (lang === "zh" || lang === "zh-Hant" ? `保留两边 ${path}` : `Kept both sides of ${path}`));
  }

  async function probeDatabase(form) {
    if (!String(form.name || "").trim()) return { ok: false, message: "Enter a connection name.", schema: [] };
    if (form.type !== "SQLite" && !String(form.host || "").trim()) return { ok: false, message: "Enter a host.", schema: [] };
    const result = await hostCall("/api/db", {
      action: "test",
      type: form.type,
      host: form.host,
      port: form.port,
      database: form.database,
      user: form.user,
      password: form.password || "",
    });
    return { ok: Boolean(result.ok), message: result.message || (result.ok ? "Connected" : "Could not connect"), schema: result.schema || [] };
  }

  function showProcess() {
    setRightTab("process");
    setIconPanel("");
    setBottomTab("output");
    setTermOpen(true);
  }

  function openBottom(tab) {
    if (tab === "terminal") {
      toggleTerm();
      return;
    }
    if (termOpen && bottomTab === tab) {
      setTermOpen(false);
      return;
    }
    setBottomTab(tab);
    setBottomFold(false);
    setTermOpen(true);
  }

  function closeTerminal(id) {
    const root = diskRootRef.current || previewRootRef.current;
    if (root) void hostCall("/api/exec", { action: "close", root, session: id });
    setTermSplit((split) => (split === id ? "" : split));
    setTerminals((list) => {
      const next = list.filter((item) => item.id !== id);
      if (!next.length) setTermOpen(false);
      else if (id === termActive) setTermActive(next[next.length - 1].id);
      return next;
    });
  }

  function newTerminal() {
    const current = terminals.find((item) => item.id === termActive);
    const picked = current ? { cwd: current.cwd, label: current.cwd } : terminalTarget(treeMark, treeKind);
    openTerminal(picked.cwd, picked.label);
    setTermMenu("");
    setBottomTab("terminal");
    setBottomFold(false);
  }

  function splitTerminal() {
    const current = terminals.find((item) => item.id === termActive);
    const picked = current ? { cwd: current.cwd, label: current.cwd } : terminalTarget(treeMark, treeKind);
    const previous = termActive;
    openTerminal(picked.cwd, picked.label);
    if (previous) setTermSplit(previous);
    setTermMenu("");
    setBottomTab("terminal");
    setBottomFold(false);
  }

  function clearTerminal() {
    setTerminals((list) => list.map((item) => (item.id === termActive ? { ...item, lines: [] } : item)));
    setTermMenu("");
  }

  function insertTermPaste(text, field) {
    const incoming = String(text).replace(/\r\n/g, "\n").replace(/\n$/, "").replace(/\n/g, " ");
    if (!incoming) return;
    termPasteApplied = true;
    const start = field?.selectionStart ?? termLine.length;
    const end = field?.selectionEnd ?? start;
    const next = `${termLine.slice(0, start)}${incoming}${termLine.slice(end)}`;
    const caret = start + incoming.length;
    setTermLine(next);
    requestAnimationFrame(() => {
      const input = document.querySelector(".term-pane.is-on input");
      input?.focus();
      input?.setSelectionRange(caret, caret);
    });
  }

  function terminalSelectionText() {
    const pane = document.querySelector(".term-pane.is-on");
    const input = pane?.querySelector("input");
    if (input && document.activeElement === input && input.selectionEnd > input.selectionStart) {
      return termLine.slice(input.selectionStart, input.selectionEnd);
    }
    const selected = window.getSelection();
    if (!selected || selected.isCollapsed || !pane?.contains(selected.anchorNode)) return "";
    let text = selected.toString();
    const value = input?.value || "";
    if (value && selected.rangeCount && selected.getRangeAt(0).intersectsNode(input) && !text.includes(value)) {
      text = `${text.replace(/\s*$/, "")} ${value}`;
    }
    return text.replace(/\u00a0/g, " ").trim();
  }

  async function copyTerminalText() {
    const input = document.querySelector(".term-pane.is-on input");
    const inField = input && document.activeElement === input && input.selectionEnd > input.selectionStart
      ? termLine.slice(input.selectionStart, input.selectionEnd)
      : "";
    const text = terminalSelectionText() || inField;
    if (!text) return false;
    await writeClipboard(text);
    setStatus(lang === "zh" || lang === "zh-Hant" ? "已复制" : "Copied");
    return true;
  }

  async function pasteIntoTerminal() {
    const input = document.querySelector(".term-pane.is-on input");
    if (!input) return;
    input.focus();
    termPasteApplied = false;
    document.execCommand("paste");
    if (termPasteApplied) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "已粘贴" : "Pasted");
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        insertTermPaste(text, input);
        setStatus(lang === "zh" || lang === "zh-Hant" ? "已粘贴" : "Pasted");
        return;
      }
    } catch {
      /* The page clipboard permission can be denied while the computer clipboard still has text. */
    }
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
      try {
        const response = await fetch("/api/local-clipboard", { cache: "no-store" });
        const text = response.ok ? await response.text() : "";
        if (text) {
          insertTermPaste(text, input);
          setStatus(lang === "zh" || lang === "zh-Hant" ? "已粘贴" : "Pasted");
          return;
        }
      } catch {
        /* The local preview can be opened without the clipboard route. */
      }
    }
    setStatus(lang === "zh" || lang === "zh-Hant" ? "没有可粘贴的内容" : "Nothing to paste");
  }

  async function runTermLine(event) {
    event.preventDefault();
    const tab = terminals.find((item) => item.id === termActive);
    if (!tab) return;
    const command = termLine.trim();
    const cwd = tab.cwd || ".";
    const terminalId = extensionHostRef.current.terminalOwner();
    if (command && command !== "clear" && terminalId && !extensionHostRef.current.activate(terminalId)) {
      setStatus(lang === "zh" || lang === "zh-Hant" ? "启用 Shell 扩展后才能运行命令" : "Enable the Shell extension to run commands");
      return;
    }
    if (command && command !== "clear") {
      const verb = command.trim().split(/\s+/)[0] || "";
      noteStudioAudit("terminal", /^[A-Za-z0-9._-]{1,40}$/.test(verb) ? verb : "command");
      const root = await ensureWorkspace();
      if (root) {
        const result = await hostCall("/api/exec", { root, session: tab.id, command, cwd: cwd === "." ? "" : cwd });
        const moved = command.match(/^cd(?:\s+(.*))?$/);
        const step = moved ? (moved[1] || "").replace(/^['"]|['"]$/g, "") : "";
        const localCwd = !moved ? cwd : !step || step === "." ? cwd : step === ".." ? (parentOf(cwd) || ".") : cwd === "." ? step : `${cwd}/${step}`;
        const nextCwd = result.cwd && result.cwd !== "." ? result.cwd : localCwd;
        setTerminals((list) => list.map((item) => (item.id === tab.id ? { ...item, cwd: nextCwd, label: nextCwd, lines: appendTerminalLines([...item.lines, `$ ${command}`], result.output || result.message || "") } : item)));
        setTermLine("");
        return;
      }
    }
    const namesIn = (dir) => {
      const prefix = dir && dir !== "." ? `${dir}/` : "";
      const names = new Set();
      Object.keys(filesRef.current).forEach((path) => {
        if (prefix && !path.startsWith(prefix)) return;
        const rest = prefix ? path.slice(prefix.length) : path;
        if (rest) names.add(rest.split("/")[0]);
      });
      return [...names].sort();
    };
    const resolve = (target) => {
      if (!target || target === ".") return cwd;
      if (target === "..") return parentOf(cwd) || ".";
      return cwd === "." ? target : `${cwd}/${target}`;
    };
    let nextCwd = cwd;
    let reply = "";
    let cleared = false;
    const [bin, ...args] = command.split(/\s+/);
    if (!command) reply = "";
    else if (bin === "pwd") reply = cwd;
    else if (bin === "ls") reply = namesIn(cwd).join("  ");
    else if (bin === "cd") {
      const dest = resolve(args[0] || ".");
      if (dest !== "." && !namesIn(parentOf(dest) || ".").includes(dest.split("/").pop())) reply = `cd: no such directory: ${args[0] || "."}`;
      else nextCwd = dest;
    } else if (bin === "cat" || bin === "head") {
      const path = resolve(args[0] || "");
      const text = filesRef.current[path];
      reply = text == null ? `cat: ${args[0] || ""}: no such file` : (bin === "head" ? String(text).split("\n").slice(0, 10).join("\n") : String(text).slice(0, 1200));
    } else if (bin === "echo") reply = args.join(" ");
    else if (bin === "clear") cleared = true;
    else if (bin === "help") reply = "pwd  ls  cd  cat  head  echo  clear  python --version  git status";
    else if (bin === "python" || bin === "python3") {
      const env = pythons.find((item) => item.id === pythonId);
      if (args.includes("--version") || args.includes("-V")) reply = `Python ${env?.version || "3.11.5"}`;
      else if (args[0] && args[0].endsWith(".py")) {
        const path = resolve(args[0]);
        const source = filesRef.current[path];
        reply = source == null ? `${bin}: can't open file '${args[0]}'` : runPythonSkill(String(source), { name: "World" }).output;
      } else reply = `${bin}: pass a .py file or --version`;
    } else if (bin === "git" && args[0] === "status") {
      const changed = Object.keys(dirty).filter((path) => dirty[path]);
      reply = changed.length ? changed.map((path) => `modified: ${path}`).join("\n") : "nothing to commit, working tree clean";
    } else if (bin === "whoami") reply = "studio";
    else reply = `command not found: ${command}`;
    setTerminals((list) => list.map((item) => (item.id === tab.id ? { ...item, cwd: nextCwd, label: nextCwd === cwd ? item.label : nextCwd, lines: cleared ? [] : [...item.lines, `$ ${termLine}`, reply].filter((line) => line !== "") } : item)));
    setTermLine("");
  }

  function dragTerm(event) {
    const startY = event.clientY;
    const startH = termH;
    const limit = Math.max(320, Math.round(window.innerHeight * 0.72));
    const move = (pointer) => setTermH(Math.min(limit, Math.max(180, startH - (pointer.clientY - startY))));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function copyTreePath(path, relative) {
    const text = relative ? (path || ".") : `/workspace/${path || ""}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setStatus(text);
    setMenu(null);
  }

  function placeTreeMenu(x, y) {
    const width = 320;
    const height = 500;
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
    };
  }

  function menuPoint(x, y) {
    const menuWidth = 340;
    const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8));
    const below = window.innerHeight - y - 12;
    if (below >= 240) return { x: left, y, maxHeight: Math.min(440, below) };
    const height = Math.min(440, Math.max(180, y - 12));
    return { x: left, y: Math.max(8, y - height), maxHeight: height };
  }

  function uniqueCopyPath(path) {
    const parent = parentOf(path);
    const base = path.split("/").pop() || "copy";
    const dot = base.lastIndexOf(".");
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : "";
    const taken = (dest) => Object.prototype.hasOwnProperty.call(filesRef.current, dest) || folders.includes(dest) || Object.keys(filesRef.current).some((item) => item.startsWith(`${dest}/`));
    for (let n = 1; n < 50; n += 1) {
      const name = n === 1 ? `${stem} copy${ext}` : `${stem} copy ${n}${ext}`;
      const dest = parent ? `${parent}/${name}` : name;
      if (!taken(dest)) return dest;
    }
    const fallback = `${stem} copy ${Date.now()}${ext}`;
    return parent ? `${parent}/${fallback}` : fallback;
  }

  function duplicateEntry(path, kind) {
    if (!path) return;
    const dest = uniqueCopyPath(path);
    const isDir = kind === "dir" || folders.includes(path) || (!Object.prototype.hasOwnProperty.call(filesRef.current, path) && Object.keys(filesRef.current).some((item) => item.startsWith(`${path}/`)));
    if (isDir) {
      const next = { ...filesRef.current };
      Object.entries(filesRef.current).forEach(([item, text]) => {
        if (item === path || item.startsWith(`${path}/`)) next[remapPath(item, path, dest)] = text;
      });
      updateFiles(next);
      setFolders((list) => [...new Set([...list, dest, ...list.filter((item) => item === path || item.startsWith(`${path}/`)).map((item) => remapPath(item, path, dest))])]);
      setTreeOpen((current) => ({ ...current, [parentOf(dest) || ""]: true, [dest]: true }));
      setTreeKind("dir");
    } else {
      if (filesRef.current[path] == null) return;
      updateFiles({ ...filesRef.current, [dest]: filesRef.current[path] });
      setTreeOpen((current) => ({ ...current, [parentOf(dest) || ""]: true }));
      setTreeKind("file");
      openFile(dest);
    }
    setTreeMark(dest);
    setMenu(null);
    setStatus(`Duplicated ${path.split("/").pop()}`);
  }

  function openFromMenu() {
    const path = menu?.path;
    const kind = menu?.kind;
    setMenu(null);
    if (!path) return;
    if (kind === "dir") {
      setTreeOpen((current) => ({ ...current, [path]: true }));
      setTreeKind("dir");
      setTreeMark(path);
      return;
    }
    setTreeKind("file");
    setTreeMark(path);
    openFile(path);
  }

  function copyEntryName(path) {
    const text = (path || "").split("/").pop() || "";
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setMenu(null);
    setStatus(text);
  }

  function copyEntryContents(path) {
    const text = filesRef.current[path];
    if (text == null) return;
    navigator.clipboard?.writeText(String(text)).catch(() => {});
    setMenu(null);
    setStatus(`Copied ${path.split("/").pop()}`);
  }

  function findFromMenu() {
    const path = menu?.path || "";
    const folder = menu?.kind === "dir" ? path : parentOf(path);
    setMenu(null);
    setRail("search");
    setShowExplorer(true);
    setFileQuery(folder ? `${folder}/` : "");
    requestAnimationFrame(() => document.getElementById("file-search")?.focus());
  }

  function collapseFromMenu() {
    const path = menu?.kind === "dir" ? menu.path : "";
    setMenu(null);
    if (!path) {
      setTreeOpen({ "": true });
      setStatus("Collapsed");
      return;
    }
    setTreeOpen((current) => {
      const next = { ...current, [path]: false };
      Object.keys(next).forEach((key) => {
        if (key.startsWith(`${path}/`)) next[key] = false;
      });
      return next;
    });
    setStatus(`Collapsed ${path.split("/").pop()}`);
  }

  function openRail(id) {
    setMenu(null);
    setRail(id);
    setShowExplorer(true);
    if (id === "files") setFileQuery("");
    if (id === "search") requestAnimationFrame(() => document.getElementById("file-search")?.focus());
  }

  function onModel(event) {
    const next = event.target.value;
    if (next && next !== "auto") setModelPinned(next);
    if (next === model) return;
    const from = findModel(model).label;
    const to = findModel(next).label;
    const allowed = findModel(next).modes || ["agent", "ask", "plan", "edit"];
    const storedMode = modes[next];
    let nextMode = allowed.includes(storedMode) ? storedMode : allowed[0];
    if (nextMode === "agent" && !studioLimits().agent) nextMode = allowed.find((item) => item !== "agent") || "ask";
    setModel(next);
    setModes((current) => ({ ...current, [next]: nextMode }));
    setMessages((current) => [
      ...current,
      {
        id: uid(),
        role: "system",
        text: `Switched model: ${from} → ${to}. ${to} is in ${modeLabel(nextMode)}. The next turn is labeled ${to} · ${modeLabel(nextMode)}.`,
      },
    ]);
  }

  function onMode(next) {
    const allowed = findModel(model).modes || ["agent", "ask", "plan", "edit"];
    if (!allowed.includes(next) || next === mode) return;
    if (next === "agent" && !studioLimits().agent) {
      setStatus(studioPlanMessage(lang, { zh: "Agent 模式需要 Basic、Pro 或 Max", en: "Agent mode requires Basic, Pro, or Max" }));
      return;
    }
    const from = modeLabel(mode);
    if (next !== "plan") setPlanDraft("");
    setModes((current) => ({ ...current, [model]: next }));
    setMessages((current) => [
      ...current,
      {
        id: uid(),
        role: "system",
        text: `Switched mode: ${findModel(model).label} changed from ${from} to ${modeLabel(next)}.`,
      },
    ]);
  }

  function restoreStarter() {
    runRef.current += 1;
    playRef.current += 1;
    setSampleChrome(false);
    updateFiles(STARTER_FILES);
    setActive("SKILL.md");
    setTabs(["SKILL.md"]);
    setPreview(initialPreview);
    setMeta(starterMeta());
    setProjectName("skill-studio");
    setProjects((list) => list.map((item) => (item.id === projectId ? { ...item, name: "skill-studio" } : item)));
    setOrigin("starter");
    setProgress([]);
    setEditing(false);
    setBusy(false);
    setPendingPlan(null);
    setRun(simulateRun(STARTER_FILES, "SKILL.md"));
    setStatus("Reopened the example project");
    setMessages((current) => [...current, { id: uid(), at: clock(), role: "system", text: "Reopened the skill-studio example." }]);
  }

  function switchProject(id) {
    if (!id || id === projectId || busy) return;
    libraryRef.current.set(projectId, capture());
    const next = libraryRef.current.get(id);
    if (next) applyProject(next);
  }

  function createNamedProject(event) {
    event.preventDefault();
    const name = newProjectName.trim();
    if (!name || busy) return;
    const id = uid();
    const scaffold = projectScaffold(name);
    const preview = {
      typeLabel: "Custom",
      modelLabel: "Auto",
      flow: [`${name} starts with a skill scaffold.`, `Run python3 scripts/run_skill.py --dry-run.`],
      expected: [`The dry run prints ${name} and dry-run.`],
      tests: ["python3 scripts/run_skill.py --dry-run"],
      databaseOp: null,
      python: detectPythonDeps(scaffold.files),
      fileList: orderedPaths(Object.keys(scaffold.files)),
      planFiles: [],
      planPending: false,
    };
    libraryRef.current.set(projectId, capture());
    const fresh = {
      id,
      name,
      files: scaffold.files,
      active: "SKILL.md",
      tabs: ["SKILL.md"],
      model: "auto",
      modes: Object.fromEntries(Object.entries({ ...defaultModes(), ...Object.fromEntries(customModels.map((item) => [item.id, "agent"])) }).map(([id, value]) => [id, studioLimits().agent ? value : "ask"])),
      messages: [{ id: uid(), at: clock(), role: "system", text: `Created project ${name}. SKILL.md, scripts, references, assets, and package.json are ready.` }],
      preview,
      meta: { ...starterMeta(), name: scaffold.slug, goal: name, lang: "en", topic: name, scriptPath: "scripts/run_skill.py", referencePath: `references/${scaffold.slug}.md`, assetPath: "assets/file-layout.txt", checkCommand: "python3 scripts/run_skill.py --dry-run" },
      origin: "starter",
      status: `Opened ${name}`,
      progress: [],
      pendingPlan: null,
      run: simulateRun(scaffold.files, "SKILL.md"),
      draft: "",
    };
    libraryRef.current.set(id, fresh);
    setProjects((list) => [...list, { id, name }]);
    setExpanded((current) => new Set(current).add(`project:${id}`));
    applyProject(fresh);
    setNewProjectName("");
  }

  function createFile(event) {
    event.preventDefault();
    const path = newPath.trim().replace(/^\/+/, "");
    if (!path || path.includes("..") || path.endsWith("/") || busy) return;
    const next = { ...filesRef.current, [path]: filesRef.current[path] ?? "\n" };
    updateFiles(next);
    openFile(path);
    setEditing(true);
    setNewPath("");
    setPreview((current) => ({ ...current, fileList: orderedPaths(Object.keys(next)) }));
    setStatus(`Created ${path}`);
  }

  function onEditPath(path, value) {
    if (!path || filesRef.current[path] == null) return;
    const previous = filesRef.current[path] ?? "";
    setBaselines((map) => (map[path] != null ? map : { ...map, [path]: previous }));
    if (editMark.current !== path) {
      pushUndo("edit");
      editMark.current = path;
      setTimeout(() => {
        if (editMark.current === path) editMark.current = "";
      }, 700);
    }
    const next = { ...filesRef.current, [path]: value };
    updateFiles(next);
    setDirty((map) => ({ ...map, [path]: true }));
    setPreview((current) => ({
      ...current,
      python: detectPythonDeps(next),
      fileList: orderedPaths(Object.keys(next)),
    }));
    if (path === active) setRun(simulateRun(next, active));
  }
  function onEdit(value) {
    onEditPath(active, value);
  }

  function syncCaret(target) {
    const pos = target.selectionStart || 0;
    selectionRef.current = { start: target.selectionStart || 0, end: target.selectionEnd || 0 };
    const before = String(target.value || "").slice(0, pos);
    const lines = before.split("\n");
    setCursorPos({ ln: lines.length, col: (lines[lines.length - 1] || "").length + 1 });
  }

  async function playRun(sourceFiles, activePath, dialectId = dialect) {
    if (!(await consumeStudioRun())) return;
    const tokenId = ++playRef.current;
    setEverRan(true);
    showProcess();
    setProcessStatus("writing");
    const simulated = simulateRun(sourceFiles, activePath, { dialect: dialectId });
    const script = skillScript(sourceFiles, activePath);
    let ran = script.path ? await runProjectFile(script.path) : { ok: false, output: "This project has no scripts/main.py." };
    const full = sampleChrome
      ? {
          ok: ran.ok,
          skillName: script.root,
          steps: [
            {
              label: script.path || "scripts/main.py",
              command: `python3 ${script.path || "scripts/main.py"}`,
              output: ran.output,
              ok: ran.ok,
            },
          ],
        }
      : simulated;
    if (dialectId === "sqlite") {
      for (const step of full.steps) {
        if (step.kind !== "sql" || !step.sqlText || !step.label.endsWith(".sql")) continue;
        const real = await runSqliteSql(step.sqlText);
        step.output = `Target database: SQLite\n${real.output}`;
        step.tables = real.tables;
        step.rows = real.rows;
        step.columns = real.columns;
        step.ok = real.ok;
        step.command = "sqlite3 :memory:";
      }
      full.ok = full.steps.every((step) => step.ok);
    }
    const shown = [];
    setRun({ ...full, steps: [], streaming: true });
    for (const step of full.steps) {
      if (playRef.current !== tokenId) return;
      setLog((items) => [
        ...items,
        {
          id: uid(),
          at: clock(),
          kind: "tool",
          tool: /pip install/.test(step.command || "") ? "install" : "command",
          text: step.command || step.label,
          path: step.label,
        },
      ]);
      const lines = String(step.output || "").split("\n");
      let acc = "";
      for (const line of lines) {
        if (playRef.current !== tokenId) return;
        acc = acc ? `${acc}\n${line}` : line;
        const partial = { ...step, output: acc, tables: [], rows: [], pending: true };
        setRun({ ...full, steps: [...shown, partial], streaming: true });
        await sleep(LINE_MS);
      }
      shown.push({ ...step, pending: false });
      setRun({ ...full, steps: shown.slice(), streaming: true });
      if (sampleChrome) {
        setLog((items) => [
          ...items,
          { id: uid(), at: clock(), kind: "point", tool: "point", text: step.output, path: step.label },
        ]);
      }
      await sleep(160);
    }
    if (playRef.current !== tokenId) return;
    setRun({ ...full, streaming: false });
    if (sampleChrome && !ran.ok && script.path) {
      const line = ran.line || problemLine(script.source, ran.output);
      setProblems([{ id: uid(), path: script.path, line, message: ran.output }]);
      startDebug(script.path, line, ran.output);
    } else if (ran.ok) setProblems([]);
    setProcessStatus(full.ok ? "done" : "error");
    setLastRunAt(clock());
    setLiveStep(full.ok ? "" : "error");
    setStatus(full.ok ? `Run passed: ${full.skillName}` : `Run failed: ${full.skillName || "no skill"}`);
  }

  async function requestModelEdits(text, paths) {
    const info = findModel(model);
    const linkedModel = studioModels.find((item) => item.id === model);
    const endpoint = (modelConns[model]?.endpoint || linkedModel?.endpoint || providerEndpoint(info.provider)).trim();
    const key = modelKeys[model] || "";
    const vendor = vendorModelId(model);
    const chinese = lang === "zh" || lang === "zh-Hant";
    const choice = modelChoice(model, modelOpts);
    const root = paths[0]?.includes("/") ? paths[0].split("/")[0] : (projectName || "my-skill");
    const prompt = [
      "Edit the existing files. Return only files that change, using this format:",
      "<<<FILE relative/path>>>",
      "full new file contents",
      "<<<END>>>",
      "Keep paths relative to the skill root. Do not add unrelated files.",
      `Request:\n${text}`,
      ...paths.map((path) => {
        const rel = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
        return `Current ${rel}:\n${String(filesRef.current[path] ?? "").slice(0, 6000)}`;
      }),
    ].join("\n\n");
    const cloud = Boolean(vendor && key && endpoint.startsWith("https://"));
    let remote = { ok: false, message: chinese ? "本机模型没有响应" : "The local model did not answer" };
    if (cloud) {
      remote = await hostCall("/api/model", {
        endpoint,
        key,
        model: vendor,
        prompt,
        context: choice.context,
        effort: choice.effort,
        fast: choice.fast,
      });
      if (remote.applied) addTrace({ kind: "note", text: `${info.label} · ${remote.applied.vendorModel || vendor}` });
    } else if (localPreviewHost()) {
      const localEndpoints = [];
      if (endpoint.startsWith("http://127.0.0.1") || endpoint.startsWith("http://localhost")) localEndpoints.push(endpoint);
      localEndpoints.push("http://127.0.0.1:11434/v1/chat/completions", "http://127.0.0.1:1234/v1/chat/completions");
      for (const localEndpoint of [...new Set(localEndpoints)]) {
        try {
          const response = await fetch("/api/local-model", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ endpoint: localEndpoint, key, model: vendor || "llama3.2", prompt }),
          });
          remote = await response.json();
          if (remote?.ok && remote.text) break;
        } catch {
          remote = { ok: false, message: chinese ? "本机模型没有响应" : "The local model did not answer" };
        }
      }
    } else if (!pluginSession()) {
      return { ok: false, message: chinese ? "先在模型里保存 API 地址和密钥，修改才会由模型生成。" : "Save this model's API endpoint and key before it can edit files." };
    }
    if ((!remote.ok || !remote.text) && pluginSession()) {
      const session = readUnifiedSession();
      const ask = session?.accessToken ? accountAskBody(prompt) : null;
      if (ask) {
        try {
          const response = await fetch("/api/model-config/ask", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json",
              authorization: `Bearer ${session.accessToken}`,
              "idempotency-key": randomBase64Url(18),
            },
            body: JSON.stringify(ask),
          });
          const payload = await response.json().catch(() => ({}));
          const answer = typeof payload?.content === "string" ? payload.content : "";
          if (response.ok && answer) remote = { ok: true, text: answer, account: true };
          else remote = { ok: false, message: accountAskMessage(payload) || remote.message };
        } catch {
          remote = { ok: false, message: remote.message };
        }
      }
    }
    if (!remote.ok || !remote.text) {
      if (!localPreviewHost()) return { ok: false, message: remote.message || (chinese ? "模型没有返回修改" : "The model did not return an edit") };
      const edits = [];
      paths.forEach((path) => {
        const before = String(filesRef.current[path] ?? "");
        const after = proposeLocalEdit(before, text, path);
        if (after && after !== before) edits.push({ path, after });
      });
      if (edits.length) return { ok: true, edits, local: true };
      return { ok: false, message: remote.message || (chinese ? "模型没有返回修改" : "The model did not return an edit") };
    }
    const parsed = parseModelFiles(remote.text, root);
    const edits = [];
    Object.entries(parsed).forEach(([path, after]) => {
      if (filesRef.current[path] == null || after === filesRef.current[path]) return;
      edits.push({ path, after });
    });
    paths.forEach((path) => {
      if (edits.some((item) => item.path === path)) return;
      const rel = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
      const after = parsed[`${root}/${rel}`];
      if (after != null && after !== (filesRef.current[path] ?? "")) edits.push({ path, after });
    });
    if (!edits.length) return { ok: false, message: chinese ? "模型没有改这些文件" : "The model did not change these files" };
    return { ok: true, edits, account: Boolean(remote.account) };
  }

  async function liveEdit(text) {
    const token = ++playRef.current;
    const fail = forcedFailure(text);
    const lower = text.toLowerCase();
    const named = Object.keys(filesRef.current).filter((item) => lower.includes(item.split("/").pop().toLowerCase()));
    const targets = named.length ? named : [filesRef.current[active] != null ? active : SAMPLE_MAIN];
    setDraft("");
    setLiveReady(false);
    setDiffMode("file");
    showProcess();
    setIconPanel("");
    setCompare(null);
    setFlowError(false);
    setFlowDetail(null);
    setOutputChange(0);
    setProcessStatus("modifying");
    setEverRan(true);
    const show = (badge, line, path) => {
      if (playRef.current !== token) return false;
      setLog((items) => [...items, { id: uid(), at: clock(), badge, text: line, path, kind: "status", tool: badge.toLowerCase(), tone: line === "error" ? "error" : undefined }]);
      return true;
    };
    const go = async (index) => {
      if (playRef.current !== token) return false;
      setFlowIndex(index);
      setLiveStep(FLOW_STEPS[index]?.id || "");
      await sleep(360);
      return playRef.current === token;
    };
    if (!(await go(0))) return;
    if (!show("INFO", "Analyzing the description", targets[0])) return;
    if (!(await go(1))) return;
    const proposed = await requestModelEdits(text, targets);
    if (playRef.current !== token) return;
    if (!proposed.ok) {
      setFlowError(true);
      setProcessStatus("error");
      setStatus(proposed.message);
      addTrace({ kind: "note", text: proposed.message });
      return;
    }
    if (proposed.account) addTrace({ kind: "note", text: lang === "zh" || lang === "zh-Hant" ? "已用登录的 invest-pro.ai 账号生成修改。确认后才会写入。" : "The signed-in invest-pro.ai account prepared this edit. It is written only after you confirm." });
    else if (proposed.local) addTrace({ kind: "note", text: lang === "zh" || lang === "zh-Hant" ? "没有可用的模型，本机按描述准备了修改。确认后才会写入。" : "No model answered, so the local editor prepared the change. It is written only after you confirm." });
    const byPath = new Map(proposed.edits.map((item) => [item.path, item.after]));
    let total = 0;
    const edits = [];
    for (const path of targets) {
      const name = path.split("/").pop();
      const before = filesRef.current[path] ?? "";
      setTreeMark(path);
      setTreeKind("file");
      setTabs((current) => (current.includes(path) ? current : [...current, path]));
      setActive(path);
      setHistoryView(null);
      if (!show("READ", `read ${name}`, path)) return;
      requestAnimationFrame(() => {
        document.querySelector(".sample-tree .tree-file.is-active, .tree .tree-file.is-active")?.scrollIntoView({ block: "nearest" });
      });
      await sleep(320);
      if (playRef.current !== token) return;
      if (fail) {
        setFlowIndex(2);
        setLiveStep("transform");
        setFlowError(true);
        show("STATUS", "error", path);
        setProcessStatus("error");
        setLastRunAt(stamp());
        setRunStats((current) => ({ runs: current.runs + 1, ok: current.ok }));
        setStatus("Error");
        return;
      }
      const nextText = byPath.get(path);
      if (nextText == null) continue;
      const diff = diffLines(before, nextText);
      edits.push({ path, after: nextText });
      setFlowIndex(2);
      setLiveStep("transform");
      await sleep(200);
      if (!show("DIFF", `${diff.adds + diff.dels} lines proposed in ${name}`, path)) return;
      total += diff.adds + diff.dels;
      setOutputChange(total);
    }
    if (!(await go(3))) return;
    await streamReview(token, { title: text, changes: edits, explored: targets.length, searches: 1, kind: "edit" });
  }

  function rememberVersions(entries) {
    if (!entries.length) return;
    setVersions((list) => [...list, ...entries]);
  }

  async function runTestNow() {
    setProcessStatus("testing");
    showProcess();
    setIconPanel("");
    const simulated = simulateRun(filesRef.current, active, { dialect });
    const steps = [];
    for (const step of simulated.steps) {
      if (step.kind === "sql" && dialect !== "sqlite") {
        const type = dialect === "postgres" ? "PostgreSQL" : dialect === "mysql" ? "MySQL" : dialect === "mongo" ? "MongoDB" : "";
        const conn = databases.find((item) => item.type === type);
        if (!conn) {
          steps.push({ ...step, ok: false, output: `No ${type || "database"} connection. Add one to run this script.\nexit 1` });
          continue;
        }
        const real = await hostCall("/api/db", { action: "query", type: conn.type, host: conn.host, port: conn.port, database: conn.database, user: conn.user, password: conn.password || "", sql: step.sqlText || "" });
        steps.push({ ...step, ok: Boolean(real.ok), output: `${real.output || real.message || "Query failed"}\nexit ${real.ok ? 0 : 1}` });
        continue;
      }
      if (step.kind !== "command" || !String(step.label || "").endsWith(".py")) {
        steps.push(step);
        continue;
      }
      const path = `${simulated.skillRoot || ""}${step.label}`;
      const real = await runProjectFile(path);
      steps.push({ ...step, command: `python3 ${path}`, output: `${real.output}\nexit ${real.ok ? 0 : 1}`, ok: real.ok });
    }
    const tests = Object.keys(filesRef.current).filter((path) => isPythonTest(path) && path.startsWith(simulated.skillRoot || ""));
    for (const path of tests) {
      const real = await runProjectFile(path);
      steps.push({ kind: "command", label: path, command: `python3 ${path}`, output: `${real.output}\nexit ${real.ok ? 0 : 1}`, ok: real.ok });
    }
    const result = { ...simulated, steps, ok: steps.every((step) => step.ok) };
    setRun(result);
    setLanes(result.steps.filter((step) => step.label).map((step) => ({ id: step.label, label: step.label.split("/").pop(), done: 1, total: 1, ok: step.ok })));
    const lines = [
      { kind: "status", tool: "status", text: `Test ${result.skillName || "skill"}` },
      ...result.steps.flatMap((step) => [
        { kind: "tool", tool: "command", text: step.command || step.label },
        { kind: "point", tool: "point", text: step.output },
      ]),
      { kind: "status", tool: result.ok ? "pass" : "fail", text: result.ok ? "Pass" : "Fail" },
    ];
    setLog((items) => [...items, ...lines.map((line) => ({ ...line, id: uid(), at: clock(), path: active }))]);
    setProcessStatus(result.ok ? "done" : "error");
    setStatus(result.ok ? "Test passed" : "Test failed");
  }

  async function runPreviewTest() {
    const bundle = skillBundle(filesRef.current, active);
    const tests = bundle.owned.filter((path) => isPythonTest(path));
    const entry = bundle.owned.find((path) => path.endsWith("/scripts/main.py") || path === "scripts/main.py");
    const targets = [...(entry ? [entry] : []), ...tests];
    if (!targets.length) return { expected: "exit 0", actual: "No Python file to run", ok: false };
    const pieces = [];
    let ok = true;
    for (const path of targets) {
      const real = await runProjectFile(path);
      ok = ok && real.ok;
      pieces.push(`$ python3 ${path}\n${real.output}\nexit ${real.ok ? 0 : 1}`);
    }
    return { expected: "exit 0", actual: pieces.join("\n\n"), ok };
  }

  function rememberDatabases(next) {
    setDatabases(next);
    const stored = next.map(({ password, ...item }) => item);
    globalThis.localStorage?.setItem("skill-studio-databases", JSON.stringify(stored));
  }

  function revealPaths(paths) {
    setFolders((list) => {
      const dirs = new Set(list);
      paths.forEach((path) => {
        const parts = path.split("/");
        for (let index = 1; index < parts.length; index += 1) dirs.add(parts.slice(0, index).join("/"));
      });
      return [...dirs];
    });
    setTreeOpen((current) => {
      const open = { ...current };
      paths.forEach((path) => {
        const parts = path.split("/");
        for (let index = 1; index < parts.length; index += 1) open[parts.slice(0, index).join("/")] = true;
      });
      return open;
    });
  }

  async function readContextFiles(list, kind) {
    const next = [];
    for (const file of list) {
      const name = file.webkitRelativePath || file.name;
      let text = "";
      if (canReadText(name)) text = (await file.text()).slice(0, 4000);
      else text = `${name} (${file.size} bytes)`;
      next.push({ id: uid(), kind, name, text });
    }
    setContexts((current) => [...current, ...next]);
  }

  async function saveDatabase(event) {
    event.preventDefault();
    const result = await probeDatabase(dbForm);
    setDbTest(result);
    if (!result.ok) return;
    const entry = { ...dbForm, id: dbEditing || uid(), schema: result.schema };
    rememberDatabases(dbEditing ? databases.map((item) => (item.id === dbEditing ? { ...item, ...entry } : item)) : [...databases, entry]);
    setDbEditing("");
    setDbOpen(false);
    setStatus(`已保存数据源 ${entry.name}`);
  }

  function focusReviewFile(file) {
    setFileView("source");
    setEditing(false);
    setHistoryView(null);
    setActive(file.path);
    setTreeMark(file.path);
    setTreeKind("file");
    setTabs((current) => (current.includes(file.path) ? current : [...current, file.path]));
    setInlineRows((current) => ({ ...current, [file.path]: file.editorRows }));
  }

  async function streamReview(token, { title, changes, explored, searches, kind, root = "", started = Date.now(), multi = false }) {
    const previous = reviewRef.current;
    if (previous && previous.status !== "applied") clearReviewRows(previous);
    const files = [];
    rememberReview({ title, status: "streaming", explored, searches, files, kind, root, started, multi });
    showProcess();
    setProcessStatus("modifying");
    for (const change of changes) {
      if (playRef.current !== token) return false;
      const before = filesRef.current[change.path] ?? "";
      const diff = diffLines(before, change.after);
      if (!diff.adds && !diff.dels) continue;
      const card = { path: change.path, adds: diff.adds, dels: diff.dels, rows: reviewHunks(diff.rows), editorRows: diff.rows, after: change.after };
      files.push(card);
      rememberReview({ title, status: "streaming", explored, searches, files: [...files], kind, root, started, multi });
      revealPaths([change.path]);
      focusReviewFile(card);
      setLog((items) => [...items, { id: uid(), at: clock(), badge: "DIFF", text: change.path, path: change.path, kind: "status", tool: "diff" }]);
      await sleep(260);
    }
    if (playRef.current !== token) return false;
    if (!files.length) {
      rememberReview(null);
      setProcessStatus("success");
      setStatus("No file changes");
      return false;
    }
    rememberReview({ title, status: "pending", explored, searches, files, kind, root, started, multi });
    setTraceOpen(true);
    setProcessStatus("pending");
    setDraft("");
    setStatus("Pending approval");
    const reviewId = extensionHostRef.current.reviewOwner();
    if (reviewId && !extensionHostRef.current.activate(reviewId)) await acceptReview();
    return true;
  }

  function rejectReview() {
    const pending = reviewRef.current;
    if (!pending || pending.status !== "pending") return;
    clearReviewRows(pending);
    rememberReview({ ...pending, status: "rejected" });
    setProcessStatus("idle");
    setStatus("Changes discarded");
    setLog((items) => [...items, { id: uid(), at: clock(), badge: "STATUS", text: "Batch rejected. No files were changed.", kind: "status", tool: "status" }]);
  }

  async function acceptReview() {
    const pending = reviewRef.current;
    if (!pending || pending.status !== "pending") return;
    setBaselines((current) => {
      const next = { ...current };
      pending.files.forEach((file) => {
        if (next[file.path] == null) next[file.path] = filesRef.current[file.path] ?? "";
      });
      return next;
    });
    const merged = { ...filesRef.current };
    pending.files.forEach((file) => { merged[file.path] = file.after; });
    updateFiles(merged);
    setDirty((map) => {
      const next = { ...map };
      pending.files.forEach((file) => { next[file.path] = true; });
      return next;
    });
    clearReviewRows(pending);
    revealPaths(pending.files.map((file) => file.path));
    if (diskRootRef.current) {
      for (const file of pending.files) {
        await hostCall("/api/write", { root: diskRootRef.current, path: file.path, text: file.after });
      }
    }
    rememberReview({ ...pending, status: "applied" });
    setLog((items) => [...items, { id: uid(), at: clock(), badge: "WRITE", text: `Applied ${pending.files.length} files`, kind: "status", tool: "write" }]);
    if (pending.kind !== "generate") {
      setProcessStatus("success");
      setStatus("Changes applied");
      return;
    }
    const scriptPath = `${pending.root}/scripts/main.py`;
    const ran = merged[scriptPath] != null ? await runProjectFile(scriptPath) : { ok: false, output: "scripts/main.py was not written." };
    const outputText = ran.output || (ran.ok ? "No output" : "The script failed");
    setRunOutput({ ok: ran.ok, path: scriptPath, text: outputText });
    setBottomFold(false);
    setBottomTab("output");
    setTermOpen(true);
    setLog((items) => [...items, { id: uid(), at: clock(), badge: ran.ok ? "STATUS" : "ERROR", text: outputText, path: scriptPath, kind: "status", tool: ran.ok ? "pass" : "fail" }]);
    if (!ran.ok) {
      const line = problemLine(merged[scriptPath], ran.output);
      setProblems([{ id: uid(), path: scriptPath, line, message: ran.output }]);
      setProcessStatus("error");
      setRunDuration(`${((Date.now() - pending.started) / 1000).toFixed(2)}s`);
      setLastRunAt(stamp());
      startDebug(scriptPath, line, ran.output);
      setStatus("Problem found. Debug is paused on that line.");
      return;
    }
    setProblems([]);
    setFlowIndex(5);
    setProcessStatus("success");
    setRunDuration(`${((Date.now() - pending.started) / 1000).toFixed(2)}s`);
    setRunStats((current) => ({ runs: current.runs + 1, ok: current.ok + 1 }));
    setLastRunAt(stamp());
    setStatus(pending.multi ? "Multi-level skill ready" : "Skill ready");
  }

  async function generateFlow(text) {
    const token = ++playRef.current;
    const started = Date.now();
    const fileContexts = Object.entries(filesRef.current)
      .filter(([path]) => path !== "数据源" && !path.startsWith("数据源/") && canReadText(path))
      .slice(0, 8)
      .map(([name, body]) => ({ kind: "file", name, text: String(body).slice(0, 1200) }));
    const dbContexts = databases.map((item) => ({ kind: "db", name: item.name, db: item, text: (item.schema || []).map((table) => `${table.name}(${table.columns.join(", ")})`).join("; ") }));
    const attached = contexts.map((item) => item.db).filter(Boolean);
    const dbList = attached.length ? attached : databases;
    const used = [...fileContexts, ...dbContexts, ...contexts];
    const root = (active && active.includes("/") ? active.split("/")[0] : projectName) || "my-skill";
    const push = (badge, line, extra = {}) => {
      if (playRef.current !== token) return false;
      setLog((items) => [...items, { id: uid(), at: clock(), badge, text: line, kind: "status", tool: badge.toLowerCase(), ...extra }]);
      return true;
    };
    const thought = () => addTrace({ kind: "thought", seconds: Math.max(1, Math.round((Date.now() - started) / 1000)) });
    let placed = null;
    let multi = false;
    const info = findModel(model);
    const linkedModel = studioModels.find((item) => item.id === model);
    const linkedEndpoint = (modelConns[model]?.endpoint || linkedModel?.endpoint || providerEndpoint(info.provider)).trim();
    const linkedKey = modelKeys[model] || "";
    const vendor = vendorModelId(model);
    const localReason = (reason) => (lang === "zh" ? `${info.label} ${reason}，这次使用本地模板。` : `${info.label} ${reason}, so this run uses the local template.`);
    let skipReason = "";
    if (!vendor) {
      skipReason = localReason(lang === "zh" ? "没有公开的 API 型号" : "has no published API id");
    } else if (!linkedKey) {
      skipReason = localReason(lang === "zh" ? "还没有保存 API 密钥" : "has no saved API key");
    } else if (!linkedEndpoint.startsWith("https://")) {
      skipReason = localReason(lang === "zh" ? "还没有可用的 API 地址" : "has no API endpoint");
    } else {
      const choice = modelChoice(model, modelOpts);
      const remote = await hostCall("/api/model", {
        endpoint: linkedEndpoint,
        key: linkedKey,
        model: vendor,
        prompt: modelFilePrompt(text, root, filesRef.current),
        context: choice.context,
        effort: choice.effort,
        fast: choice.fast,
      });
      if (remote.applied) addTrace({ kind: "note", text: `Model request used ${remote.applied.vendorModel || vendor}, context ${remote.applied.contextTokens ? remote.applied.contextTokens.toLocaleString("en-US") : "unpublished"} tokens, effort ${remote.applied.effort || "default"}${remote.applied.fast ? ", fast" : ""}${remote.applied.dropped?.length ? `. The provider ignored ${remote.applied.dropped.join(", ")}.` : "."}` });
      if (remote.ok && remote.text) {
        const parsed = parseModelFiles(remote.text, root);
        placed = Object.keys(parsed).length ? parsed : { [`${root}/SKILL.md`]: remote.text };
      } else {
        thought();
        addTrace({ kind: "tool", title: "Model request", body: remote.message || "The model request failed" });
        if (!push("ERROR", remote.message || "The model request failed")) return;
        skipReason = localReason(lang === "zh" ? "的请求没有成功" : "request did not succeed");
      }
    }
    if (!placed) {
      if (skipReason) addTrace({ kind: "note", text: skipReason });
      const built = buildSkillFiles({ text, contexts: used, databases: dbList });
      multi = Boolean(built.multi);
      placed = Object.fromEntries(Object.entries(built.files).map(([path, content]) => {
        const relative = path.replace(/^MY-SKILL\/[^/]+\//, "");
        return [`${root}/${relative}`, content];
      }));
    }
    showProcess();
    setProcessStatus("modifying");
    setRunDuration("");
    setEverRan(true);
    setFlowError(false);
    setFlowIndex(0);
    setOutputChange(0);
    setRunOutput(null);
    thought();
    if (!push("INFO", `${findModel(model).label} is reading the request for ${root}...`)) return;
    await sleep(280);
    if (playRef.current !== token) return;
    setFlowIndex(1);
    thought();
    addTrace({ kind: "tool", title: `Read ${fileContexts.length} project files`, body: fileContexts.map((item) => item.name).join("\n"), path: active });
    fileContexts.slice(0, 4).forEach((item) => addTrace({ kind: "explore", title: item.name.split("/").pop(), path: item.name }));
    if (!push("READ", `Read ${fileContexts.length} project files`, { path: active })) return;
    for (const item of contexts) {
      if (item.kind === "db" || item.kind === "table") {
        if (!push("DB", `Read table ${item.name}`, { path: item.name })) return;
      } else if (!push("READ", `Read context ${item.name}`, { path: item.name })) return;
    }
    for (const item of dbList) {
      if (!push("DB", `Connect ${item.type} ${item.name}`, { path: item.name })) return;
    }
    await sleep(220);
    setFlowIndex(2);
    thought();
    addTrace({ kind: "tool", title: multi ? "Building a multi-level skill" : "Preparing a change batch", body: "" });
    if (!push("INFO", multi ? "Building a multi-level skill..." : "Preparing a change batch...")) return;
    const changes = Object.entries(placed).map(([path, after]) => ({ path, after }));
    await streamReview(token, { title: text, changes, explored: fileContexts.length, searches: Math.max(1, contexts.length), kind: "generate", root, started, multi });
  }

  async function runByMode(text) {
    const currentMode = mode;
    const info = findModel(model);
    const note = (badge, line) => {
      setLog((items) => [...items, { id: uid(), at: clock(), badge, text: line, path: active, kind: "status", tool: badge.toLowerCase() }]);
    };
    if (currentMode === "agent" && !studioLimits().agent) {
      setStatus(studioPlanMessage(lang, { zh: "Agent 模式需要 Basic、Pro 或 Max", en: "Agent mode requires Basic, Pro, or Max" }));
      return;
    }
    showProcess();
    setIconPanel("");
    if (currentMode === "agent" || currentMode === "edit") {
      const script = pendingScript(text, meta?.checkCommand || "python3 scripts/main.py");
      const choice = await askCommand(script);
      if (choice !== "run") {
        if (choice === "skip") {
          addTrace({ kind: "note", text: "Skipped the command." });
          setProcessStatus("idle");
          setStatus("Command skipped");
        }
        return;
      }
    }
    const started = Date.now();
    const thought = () => addTrace({ kind: "thought", seconds: Math.max(1, Math.round((Date.now() - started) / 1000)) });
    if (currentMode === "ask") {
      thought();
      addTrace({ kind: "tool", title: "Read the open skill", body: active || "", path: active });
      note("INFO", `${info.label} · Ask`);
      note("READ", "Read the open skill");
      note("STATUS", text ? `Answer only: ${text}` : "Ask does not modify files or run commands.");
      setProcessStatus("success");
      setStatus("Ask");
      setDraft("");
      return;
    }
    if (!text) {
      note("STATUS", currentMode === "edit" ? "Edit needs a description and does not run commands." : "Describe a change before planning.");
      return;
    }
    if (currentMode === "plan") {
      setPlanDraft(text);
      thought();
      addTrace({ kind: "tool", title: "Draft a plan", body: text });
      note("INFO", `${info.label} · Plan`);
      note("READ", "Read the open skill");
      note("STATUS", `Plan: build a skill for "${text}". Confirm to write the files.`);
      setStatus("Waiting for confirmation");
      return;
    }
    if (currentMode === "edit") {
      thought();
      addTrace({ kind: "tool", title: "Edit files", body: text });
      note("INFO", `${info.label} · Edit`);
      await liveEdit(text);
      note("STATUS", "Edit changed files only. No command was run.");
      return;
    }
    note("INFO", `${info.label} · Agent`);
    await generateFlow(text);
  }

  function saveExtraModel(event) {
    event.preventDefault();
    const name = modelForm.name.trim();
    if (!name || !modelForm.modes.length) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "model";
    const entry = {
      id: studioModels.some((item) => item.id === id) ? `${id}-${studioModels.length + 1}` : id,
      label: name,
      provider: modelForm.provider,
      endpoint: modelForm.endpoint.trim(),
      style: "auto",
      modes: modelForm.modes,
    };
    const next = [...studioModels, entry];
    setStudioModels(next);
    globalThis.localStorage?.setItem(EXTRA_MODEL_KEY, JSON.stringify(next));
    rememberModelLink(entry.id, entry.endpoint, modelForm.key);
    setModel(entry.id);
    setModes((current) => ({ ...current, [entry.id]: entry.modes.includes(mode) ? mode : entry.modes[0] }));
    setAddModelOpen(false);
    setModelForm({ name: "", provider: "xAI", endpoint: "", key: "", modes: ["agent", "ask", "plan", "edit"] });
    setStatus(`Added ${entry.label}`);
  }

  function gateAction(kind) {
    const command = meta?.checkCommand || "";
    const db = preview?.databaseOp || "";
    const needs =
      kind === "delete" ||
      ((kind === "run" || kind === "test") && (isProdDeploy(envName, command) || isDatabaseWrite(db)));
    if (!needs) {
      if (kind === "test") runTestNow();
      if (kind === "run") {
        if (sampleChrome && draft.trim()) runByMode(draft.trim());
        else playRun(filesRef.current, active, dialect);
      }
      return;
    }
    const label = kind === "delete" ? `delete ${active}` : kind === "run" ? "run this command" : "test this command";
    setConfirm({ kind, step: 1, label, path: active });
  }

  function onConfirmYes() {
    const pending = confirmRef.current;
    const next = advanceConfirm(pending);
    confirmRef.current = next.pending;
    setConfirm(next.pending);
    if (!next.commit || !pending) return;
    if (pending.kind === "delete") {
      const path = pending.path;
      if (!path) return;
      if (pending.entryKind === "dir") {
        const filesNext = {};
        Object.entries(filesRef.current).forEach(([key, value]) => {
          if (key === path || key.startsWith(`${path}/`)) return;
          filesNext[key] = value;
        });
        updateFiles(filesNext);
        setFolders((list) => list.filter((item) => item !== path && !item.startsWith(`${path}/`)));
        keepListed(filesNext);
        setStatus(`Deleted ${path}`);
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(filesRef.current, path)) return;
      const filesNext = { ...filesRef.current };
      delete filesNext[path];
      updateFiles(filesNext);
      keepListed(filesNext);
      setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tool: "write", text: `Deleted ${path}`, path }]);
      setStatus(`Deleted ${path}`);
      return;
    }
    if (pending.kind === "test") runTestNow();
    if (pending.kind === "run") playRun(filesRef.current, active, dialect);
  }

  function confirmEnvironment() {
    const path = active && filesRef.current[active]?.includes("name:") ? active : "SKILL.md";
    if (!filesRef.current[path]) return;
    const config = envConfig(envName);
    const nextText = writeEnvironment(filesRef.current[path], envName, config);
    updateFiles({ ...filesRef.current, [path]: nextText });
    rememberVersions([{ id: uid(), at: clock(), path, text: nextText, label: `Environment ${envName} ${path}` }]);
    setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tool: "write", text: `Wrote ${envName} host ${config.host} into ${path}`, path }]);
    setStatus(`Environment ${envName} written to ${path}`);
  }

  function commitImport() {
    const skill = importedSkill(importText);
    if (!skill || busy) return;
    updateFiles({ ...filesRef.current, [skill.path]: skill.content });
    openFile(skill.path);
    setEditing(true);
    setImportOpen(false);
    setImportText("");
    rememberVersions([{ id: uid(), at: clock(), path: skill.path, text: skill.content, label: `Import ${skill.path}` }]);
    setStatus(`Opened ${skill.path}`);
  }

  function exportTree() {
    const bytes = zipFiles(filesRef.current);
    const blob = new Blob([bytes], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${String(projectName || "skill").replace(/[^a-z0-9_-]+/gi, "-") || "skill"}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function openVersion(version) {
    setHistoryView(version);
    setDiffMode("file");
    setEditing(false);
    setActive(version.path);
    setTabs((current) => (current.includes(version.path) ? current : [...current, version.path]));
  }

  function restoreVersion(version) {
    const next = { ...filesRef.current, [version.path]: version.text };
    updateFiles(next);
    const saved = { id: uid(), at: clock(), path: version.path, text: version.text, label: `Restored ${version.path}` };
    rememberVersions([saved]);
    setHistoryView(null);
    setActive(version.path);
    setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tool: "write", text: `Restored ${version.path}`, path: version.path }]);
    setStatus(`Restored ${version.path}`);
  }

  async function streamPlan(plan, options = {}) {
    const tokenId = ++runRef.current;
    playRef.current += 1;
    const resume = Boolean(options.resume);
    const request = options.text || plan.requestText || "";
    plan.requestText = request;
    resumeRef.current = { plan };
    const contextFiles = { ...filesRef.current };
    setBusy(true);
    setStarted(true);
    setCanResume(false);
    setEditing(false);
    setPendingPlan(null);
    setSampleChrome(false);
    setEverRan(true);
    setCompare(null);
    setProcessStatus("analyzing");
    showProcess();
    setIconPanel("");
    setDrawer("");
    let current = resume || plan.mode !== "create" ? { ...filesRef.current } : {};
    if (!resume && plan.mode === "create") {
      updateFiles({});
      setTabs([]);
      setActive("");
      setPreview({ ...plan.preview, fileList: [], planFiles: [], planPending: false });
      setLog([]);
      setCharts(null);
      setLogMark("");
      setBaselines({});
      setVersions([]);
      setHistoryView(null);
      setLanes([]);
      await Promise.resolve();
    } else if (!resume) {
      setDiffMode("side");
      setPreview({ ...plan.preview, fileList: orderedPaths(Object.keys(current)), planFiles: [], planPending: false });
      const prior = [];
      const base = {};
      for (const item of plan.write) {
        if (current[item.path] == null) continue;
        base[item.path] = current[item.path];
        prior.push({ id: uid(), at: clock(), path: item.path, text: current[item.path], label: `Before ${item.path}` });
      }
      if (Object.keys(base).length) setBaselines((prev) => ({ ...prev, ...base }));
      rememberVersions(prior);
    }
    if (runRef.current !== tokenId) return;
    setLog((items) => [
      ...items,
      { id: uid(), at: clock(), kind: "status", tone: "info", text: resume ? "Resuming from the next unwritten file." : contextNote(contextFiles, request) },
    ]);
    setProcessStatus("generating");
    await sleep(80);
    if (runRef.current !== tokenId) return;
    const queue = unwritten(plan.write, current);
    const { serial, parallel } = parallelLanes(queue);
    const grown = Object.keys(current);
    let seenPip = "";
    const alive = () => runRef.current === tokenId;
    async function reveal(item, index, total) {
      const content = item.content ?? "";
      const priorText = current[item.path] && content.startsWith(current[item.path]) ? current[item.path] : "";
      if (!priorText) pushUndo(`write ${item.path}`);
      setProcessStatus("writing");
      setStatus(`Writing ${item.path} (${index}/${total})`);
      setActive(item.path);
      setTabs((open) => (open.includes(item.path) ? open : [...open, item.path]));
      setProgress((items) => [...items.filter((row) => row.path !== item.path), { path: item.path, state: "writing" }]);
      setLog((items) => [
        ...items,
        { id: uid(), at: clock(), kind: "status", tone: "info", text: `Writing ${item.path} (${index}/${total})`, path: item.path },
        { id: uid(), at: clock(), kind: "tool", tone: "tool", tool: "read", text: `read file ${item.path}`, path: item.path },
        { id: uid(), at: clock(), kind: "tool", tone: "tool", tool: "write", text: `write file ${item.path}`, path: item.path },
        { id: uid(), at: clock(), kind: "progress", tone: "info", text: `${index}/${total}`, path: item.path },
      ]);
      for (let end = Math.min(content.length, priorText.length + 16); ; end = Math.min(content.length, end + 16)) {
        if (!alive()) return false;
        current[item.path] = content.slice(0, end);
        updateFiles({ ...current });
        if (codeRef.current) codeRef.current.scrollTop = codeRef.current.scrollHeight;
        if (end >= content.length) break;
        await sleep(24);
      }
      grown.push(item.path);
      setProgress((items) => items.map((row) => (row.path === item.path ? { ...row, state: "done" } : row)));
      setLog((items) => [...items, { id: uid(), at: clock(), kind: "progress", tone: "success", text: `Wrote ${item.path}`, path: item.path }]);
      const python = detectPythonDeps(current);
      if (python.command && python.command !== seenPip) {
        seenPip = python.command;
        setLog((items) => [...items, { id: uid(), at: clock(), kind: "tool", tone: "tool", tool: "install", text: python.command, path: item.path }]);
      }
      if (plan.mode === "create") setPreview((prev) => ({ ...prev, fileList: [...new Set(grown)] }));
      return true;
    }
    for (let index = 0; index < serial.length; index += 1) {
      if (!alive()) return;
      const item = serial[index];
      if (item.delete) {
        pushUndo(`delete ${item.path}`);
        delete current[item.path];
        updateFiles({ ...current });
        setLog((items) => [...items, { id: uid(), at: clock(), kind: "tool", tone: "tool", tool: "write", text: `remove file ${item.path}`, path: item.path }]);
        continue;
      }
      const ok = await reveal(item, index + 1, serial.length);
      if (!ok) return;
    }
    if (parallel.length) {
      setLog((items) => [
        ...items,
        ...parallel.map((lane) => ({ id: `lane-${lane.id}`, at: clock(), kind: "progress", tone: "info", text: `${lane.label} 0/${lane.files.length}`, path: lane.prefix })),
      ]);
      const cursors = parallel.map((lane) => ({ lane, fileIndex: 0, char: 0, primed: false }));
      while (cursors.some((cursor) => cursor.fileIndex < cursor.lane.files.length)) {
        if (!alive()) return;
        for (const cursor of cursors) {
          if (cursor.fileIndex >= cursor.lane.files.length) continue;
          const item = cursor.lane.files[cursor.fileIndex];
          const content = item.content ?? "";
          if (!cursor.primed) {
            const existing = current[item.path] && content.startsWith(current[item.path]) ? current[item.path].length : 0;
            if (!existing) pushUndo(`write ${item.path}`);
            cursor.char = existing;
            cursor.primed = true;
            setTabs((open) => (open.includes(item.path) ? open : [...open, item.path]));
            setLog((items) => [...items, { id: uid(), at: clock(), kind: "tool", tone: "tool", tool: "write", text: `write file ${item.path}`, path: item.path }]);
          }
          cursor.char = Math.min(content.length, cursor.char + 16);
          current[item.path] = content.slice(0, cursor.char);
          if (cursor.char >= content.length) {
            cursor.fileIndex += 1;
            cursor.char = 0;
            cursor.primed = false;
            grown.push(item.path);
            setLog((items) => [...items, { id: uid(), at: clock(), kind: "progress", tone: "success", text: `Wrote ${item.path}`, path: item.path }]);
          }
        }
        updateFiles({ ...current });
        const lead = cursors.find((cursor) => cursor.fileIndex < cursor.lane.files.length);
        if (lead) setActive(lead.lane.files[lead.fileIndex].path);
        setProgress(cursors.filter((cursor) => cursor.fileIndex < cursor.lane.files.length).map((cursor) => ({ path: cursor.lane.files[cursor.fileIndex].path, state: "writing" })));
        setLanes(cursors.map((cursor) => ({ id: cursor.lane.id, label: cursor.lane.label, done: cursor.fileIndex, total: cursor.lane.files.length })));
        setLog((items) => items.map((item) => {
          const lane = cursors.find((cursor) => item.id === `lane-${cursor.lane.id}`);
          return lane ? { ...item, at: clock(), tone: "info", text: `${lane.lane.label} ${lane.fileIndex}/${lane.lane.files.length}` } : item;
        }));
        if (codeRef.current) codeRef.current.scrollTop = codeRef.current.scrollHeight;
        await sleep(24);
      }
      setLanes([]);
    }
    if (runRef.current !== tokenId) return;
    updateFiles(current);
    const focus = plan.focus || active;
    const notes = previewNotes(plan.preview?.typeLabel || plan.meta?.typeLabel);
    setPreview({
      ...plan.preview,
      fileList: orderedPaths(Object.keys(current)),
      planFiles: [],
      planPending: false,
      python: detectPythonDeps(current),
      risk: notes.risk,
      missing: notes.missing,
    });
    setMeta(plan.meta);
    if (plan.mode === "create") {
      setProjectName(plan.projectName);
      setProjects((list) => list.map((item) => (item.id === projectId ? { ...item, name: plan.projectName } : item)));
    }
    setOrigin(plan.origin || "generated");
    setActive(focus);
    setTabs((open) => {
      const base = plan.mode === "create" ? orderedPaths(Object.keys(current)).slice(0, 6) : open;
      return base.includes(focus) ? base : [focus, ...base].slice(0, 8);
    });
    const nextCharts = plan.preview?.charts || plan.meta?.charts || null;
    setCharts(nextCharts);
    if (nextCharts) {
      setChart("flow");
      setRightTab("chart");
    }
    setProcessStatus("done");
    const written = current;
    setExpanded((open) => {
      const next = new Set(open);
      next.add(`project:${projectId}`);
      for (const path of Object.keys(written)) {
        const parts = path.split("/");
        let acc = "";
        for (let index = 0; index < parts.length - 1; index += 1) {
          acc = acc ? `${acc}/${parts[index]}` : parts[index];
          next.add(`${projectId}:${acc}`);
        }
      }
      return next;
    });
    rememberVersions(
      plan.write
        .filter((item) => !item.delete)
        .map((item) => ({ id: uid(), at: clock(), path: item.path, text: current[item.path] ?? "", label: `Write ${item.path}` })),
    );
    if (!seenPip) setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tone: "info", text: "No third-party Python dependencies. No pip install is needed.", path: focus }]);
    for (const [path, text] of Object.entries(current)) {
      if (!path.endsWith("SKILL.md")) continue;
      const missing = frontmatterIssues(text);
      if (missing.length) {
        setLog((items) => [...items, { id: uid(), at: clock(), kind: "status", tone: "warning", text: `Warning: ${path} is missing ${missing.join(" and ")}.`, path }]);
      }
    }
    setLog((items) => [...items, { id: uid(), at: clock(), kind: "tool", tone: "tool", tool: "command", text: plan.meta?.checkCommand || "run", path: focus }]);
    setStatus("Write finished");
    const badge = badgeRef.current;
    setMessages((items) => [
      ...items,
      {
        id: uid(),
        role: "assistant",
        model: badge.id,
        style: badge.style,
        mode: plan.doneMode || "agent",
        text: plan.doneText || plan.assistant,
      },
    ]);
    setBusy(false);
    resumeRef.current = null;
    setCanResume(false);
    await playRun(current, focus);
  }

  async function onSubmit(event, placement, preset) {
    event?.preventDefault();
    const text = String(preset || draft).trim();
    if (busy) return;
    if (!text) {
      await playRun(filesRef.current, active, dialect);
      return;
    }
    setTracePrompt(text);
    setTraceEvents([]);
    setTraceOpen(false);
    if (sampleChrome && !placement) {
      await runByMode(text);
      return;
    }
    const selected = model;
    const selectedInfo = findModel(selected);
    const selectedMode = studioModeFor(modes[selected], allowAgent);
    badgeRef.current = selectedInfo;
    const hasNested = Object.keys(filesRef.current).some((path) => nestedSkillRoot(path));
    let usedPlacement = placement;
    if (!usedPlacement && hasNested && !/重新创建|从头|recreate|start over/i.test(text)) usedPlacement = "revise";
    if (preset) setDraft(text);
    else setDraft("");
    const batch = parseBatch(text);
    if (batch && selectedMode === "agent" && placement !== "add") {
      const plan = buildBatch(batch, { name: projectName, meta }, selectedInfo);
      setMessages((current) => [
        ...current,
        { id: uid(), at: clock(), role: "user", text },
        { id: uid(), at: clock(), role: "assistant", model: selectedInfo.id, style: selectedInfo.style, mode: "agent", text: plan.startNote },
      ]);
      await streamPlan({ ...plan, requestText: text }, { text });
      return;
    }
    if (selectedMode === "ask") {
      const answer = answerTurn({
        text,
        model: selectedInfo.style,
        modelLabel: selectedInfo.label,
        action: placement === "add" ? "add" : "ask",
        project: { name: projectName, origin, files: filesRef.current, meta, active },
      });
      setMessages((current) => [
        ...current,
        { id: uid(), at: clock(), role: "user", text },
        { id: uid(), at: clock(), role: "assistant", model: selectedInfo.id, style: selectedInfo.style, mode: "ask", text: answer.assistant },
      ]);
      setPreview((current) => ({ ...current, planPending: false, planFiles: [], askNote: "Ask did not change files." }));
      setStatus("Ask did not change files");
      return;
    }
    let plan;
    try {
      plan = planTurn({
        text,
        model: selectedInfo.style,
        modelLabel: selectedInfo.label,
        placement: usedPlacement,
        interaction: selectedMode,
        dialect,
        vectorStore,
        project: { name: projectName, origin, files: filesRef.current, meta, active },
      });
    } catch (error) {
      setMessages((current) => [
        ...current,
        { id: uid(), at: clock(), role: "user", text },
        { id: uid(), at: clock(), role: "assistant", model: selectedInfo.id, style: selectedInfo.style, mode: selectedMode, text: `Generation failed: ${error.message}` },
      ]);
      return;
    }
    if (selectedMode === "plan") {
      const planFiles = plan.write.map((item) => `${item.delete ? "Delete" : "Write"} ${item.path}`);
      setPendingPlan({ ...plan, requestText: text });
      setPreview((current) => ({
        ...current,
        ...plan.preview,
        fileList: orderedPaths(Object.keys(filesRef.current)),
        planFiles,
        planPending: true,
      }));
      setMessages((current) => [
        ...current,
        { id: uid(), at: clock(), role: "user", text },
        { id: uid(), at: clock(), role: "assistant", model: selectedInfo.id, style: selectedInfo.style, mode: "plan", text: plan.assistant },
      ]);
      setStatus("Plan is ready. Files are unchanged.");
      return;
    }
    setMessages((current) => [
      ...current,
      { id: uid(), at: clock(), role: "user", text },
      { id: uid(), at: clock(), role: "assistant", model: selectedInfo.id, style: selectedInfo.style, mode: "agent", text: plan.startNote },
    ]);
    await streamPlan({ ...plan, requestText: text }, { text });
  }

  async function confirmPlan() {
    if (planDraft) {
      const text = planDraft;
      setPlanDraft("");
      setLog((items) => [...items, { id: uid(), at: clock(), badge: "STATUS", text: "Plan confirmed. Writing files.", path: active, kind: "status", tool: "status" }]);
      generateFlow(text);
      return;
    }
    if (!pendingPlan || busy) return;
    const label = findModel(model).label;
    setMessages((current) => [
      ...current,
      { id: uid(), at: clock(), role: "system", text: `Confirmed the plan. Writing as ${label} · Agent.` },
    ]);
    await streamPlan({
      ...pendingPlan,
      requestText: pendingPlan.requestText || "",
      doneMode: "agent",
      doneText: `[${label} · Agent] Confirmed the plan and wrote ${pendingPlan.write.length} paths.`,
    }, { text: pendingPlan.requestText || "" });
  }

  async function connectGithub(event, branch) {
    event?.preventDefault();
    const repo = repoInput.trim();
    if (!repo || gitBusy) return;
    setGitBusy(true);
    try {
      const loaded = await connectRepo({ repo, token, branch: branch || undefined });
      setGithub(loaded);
      setGitBranch(loaded.branch);
      setPreview((current) => ({ ...current, githubError: "" }));
      setStatus(`Connected ${loaded.owner}/${loaded.name}`);
    } catch (error) {
      setGithub((current) => (current ? { ...current, error: error.message } : { error: error.message, branches: [], files: [], skills: [] }));
      setPreview((current) => ({ ...current, githubError: error.message }));
      setStatus("Could not connect to the repository");
    } finally {
      setGitBusy(false);
    }
  }

  async function openRemoteSkill(skill) {
    if (!github || gitBusy || busy) return;
    setGitBusy(true);
    try {
      const loaded = await fetchSkillFiles({
        owner: github.owner,
        name: github.name,
        root: skill.root,
        ref: github.branch,
        token,
        paths: github.files,
      });
      const secret = token.trim();
      if (secret && Object.values(loaded).some((content) => content.includes(secret))) {
        throw new Error("A loaded file contains this page's token. Write cancelled.");
      }
      const next = { ...filesRef.current, ...loaded };
      updateFiles(next);
      openFile(skill.skillPath);
      setPreview((current) => ({
        ...current,
        githubError: "",
        fileList: orderedPaths(Object.keys(next)),
        python: detectPythonDeps(next),
      }));
      setMessages((current) => [
        ...current,
        { id: uid(), at: clock(), role: "system", text: `Opened skill ${skill.name} from ${github.owner}/${github.name}. The token was not written to a file.` },
      ]);
      setRail("files");
      setStatus(`Opened repository skill ${skill.name}`);
      setRun(simulateRun(next, skill.skillPath));
    } catch (error) {
      setPreview((current) => ({ ...current, githubError: error.message }));
      setStatus("Could not open the repository skill");
    } finally {
      setGitBusy(false);
    }
  }

  function onUploadFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!acceptedUpload(file.name)) {
      setUploadName("");
      setStatus("Only text files are read: txt, md, sql, json, csv, yaml, yml, toml, xml, py, js, ts, sh, env.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      if (looksBinary(text)) {
        setUploadName("");
        setStatus("That file looks binary and was not added to the description.");
        return;
      }
      setDraft((current) => mergeUpload(current, text));
      setUploadName(file.name);
      setStatus(`Read ${file.name}`);
    };
    reader.readAsText(file);
  }

  function onDialect(next) {
    setDialect(next);
    const applied = reapplyDialect({ files: filesRef.current, meta, dialect: next, active });
    setMessages((current) => [
      ...current,
      { id: uid(), at: clock(), role: "system", text: `Switched database to ${dialectLabel(next)}. The password and connection URL were not written to a file.` },
    ]);
    if (!applied) {
      setPreview((current) => ({ ...current, databaseTarget: dialectLabel(next) }));
      return;
    }
    updateFiles(applied.files);
    setMeta(applied.meta);
    setActive(applied.focus);
    setTabs((open) => (open.includes(applied.focus) ? open : [...open, applied.focus]));
    const label = dialectLabel(next);
    const retarget = (line) =>
      String(line)
        .replace(/目标数据库：[^。]+/g, `目标数据库：${label}`)
        .replace(/Target database: [^.\n]+/g, `Target database: ${label}`);
    setPreview((current) => ({
      ...current,
      databaseOp: applied.meta.databaseOp,
      databaseTarget: label,
      flow: (current.flow || []).map(retarget),
      expected: (current.expected || []).map(retarget),
      fileList: orderedPaths(Object.keys(applied.files)),
    }));
    if (next === "sqlite") playRun(applied.files, applied.focus, next);
    else setRun(simulateRun(applied.files, applied.focus, { dialect: next }));
  }

  async function testDb() {
    if (dialect === "sqlite") {
      const skill = skillForPath(filesRef.current, active);
      const root = skill?.root || "";
      const entry = Object.entries(filesRef.current).find(([path]) => (root ? path.startsWith(root) : !nestedSkillRoot(path)) && path.endsWith(".sql"));
      if (!entry) {
        setDbOk(false);
        setDbMessage("This skill has no SQL. SQLite only runs generated statements in the browser.");
        return;
      }
      const real = await runSqliteSql(entry[1]);
      setDbOk(real.ok);
      setDbMessage(real.ok ? "SQLite ran in the browser. The rows are in the run result." : real.output);
      setRun({
        ok: real.ok,
        skillName: skill?.name || "sqlite",
        skillRoot: root,
        streaming: false,
        steps: [
          {
            kind: "sql",
            label: entry[0],
            command: "sqlite3 :memory:",
            output: `Target database: SQLite\n${real.output}`,
            ok: real.ok,
            tables: real.tables,
            pending: false,
          },
        ],
      });
      return;
    }
    setDbMessage("Testing connection…");
    setDbOk(false);
    try {
      const response = await fetch("/api/db-ping", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: dialect,
          host: dbHost,
          port: dbPort,
          database: dbName,
          user: dbUser,
          password: dbPassword,
          url: dbUrl,
        }),
      });
      const result = await response.json();
      setDbOk(Boolean(result.ok));
      setDbMessage(result.message || "Connection failed");
    } catch (error) {
      setDbOk(false);
      setDbMessage(`Connection test failed: ${error.message}. The rest of the studio still works.`);
    }
  }

  function onVector(next) {
    setVectorStore(next);
    setVectorMessage("");
    setVectorOk(false);
    if (!next) return;
    const applied = applyVectorStore({ files: filesRef.current, store: next, active });
    const label = vectorLabel(next);
    if (applied) {
      updateFiles(applied.files);
      setActive(applied.focus);
      setTabs((open) => (open.includes(applied.focus) ? open : [...open, applied.focus]));
      setMeta((current) => ({ ...current, vectorStore: next, databaseOp: applied.line }));
      setPreview((current) => ({ ...current, databaseOp: applied.line }));
    }
    setMessages((current) => [
      ...current,
      { id: uid(), at: clock(), role: "system", text: `Switched vector store to ${label}. The API key stays on this page and was not written to a file.` },
    ]);
    setStatus(`Vector store: ${label}`);
  }

  async function testVector() {
    const spec = VECTOR_STORES.find((item) => item.id === vectorStore);
    if (!spec) {
      setVectorOk(false);
      setVectorMessage("Choose a vector store first.");
      return;
    }
    const url = String(vectorFields.url || "").trim();
    const host = String(vectorFields.host || "").trim();
    if (!url && !host) {
      setVectorOk(false);
      setVectorMessage("No URL. No default account was filled in.");
      return;
    }
    setVectorMessage("Testing connection…");
    setVectorOk(false);
    try {
      const response = await fetch("/api/vector-ping", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: spec.id, url, host, port: vectorFields.port || spec.port }),
      });
      const result = await response.json();
      const secret = String(vectorFields.key || "");
      const message = secret ? String(result.message || "").split(secret).join("••••") : result.message;
      setVectorOk(Boolean(result.ok));
      setVectorMessage(message || "Connection failed");
    } catch (error) {
      setVectorOk(false);
      setVectorMessage(`Connection test failed: ${error.message}. The rest of the studio still works.`);
    }
  }

  function addModel(event) {
    event.preventDefault();
    const next = addCustomModel(customModels, { name: modelDraft, provider: modelProvider });
    if (next.length === customModels.length) return;
    const added = next[next.length - 1];
    writeCustomModels(localStorage, next);
    setCustomModels(next);
    setModes((current) => ({ ...current, [added.id]: current[added.id] || (studioLimits().agent ? "agent" : "ask") }));
    setModel(added.id);
    setModelDraft("");
    const providerLabel = PROVIDERS.find((item) => item.id === added.provider)?.label || added.provider;
    setMessages((current) => [
      ...current,
      {
        id: uid(),
        role: "system",
        text: `Added ${added.label} (${providerLabel}). It stays on this page and was not written to a file. Mode is Agent.`,
      },
    ]);
  }

  const allModels = [...MODELS.map((item) => ({ ...item, style: item.id, provider: "" })), ...customModels];
  const content = active ? files[active] ?? "" : "";
  const shown = historyView && historyView.path === active ? historyView.text : content;
  const previousText = Object.prototype.hasOwnProperty.call(baselines, active) ? baselines[active] : null;
  const environment = envConfig(envName);
  const failure = failurePreview({ checkCommand: meta?.checkCommand, flow: preview.flow });
  const writing = new Set(progress.filter((item) => item.state === "writing" || item.state === "remove").map((item) => item.path));
  const modelName = findModel(model).label;
  const sendLabel = busy ? "Writing…" : mode === "plan" ? "Plan" : mode === "ask" ? "Ask" : "Send";
  const repoFiles = github?.files || [];
  const visibleRepoFiles = repoFiles.slice(0, 40);
  function rememberRecent(name) {
    if (!name) return;
    setRecentProjects((list) => [name, ...list.filter((item) => item !== name)].slice(0, 10));
  }
  function projectIsOpen(root) {
    return Object.keys(filesRef.current).some((path) => path === root || path.startsWith(`${root}/`));
  }
  function focusProject(root) {
    const entry = filesRef.current[`${root}/SKILL.md`] != null
      ? `${root}/SKILL.md`
      : Object.keys(filesRef.current).find((path) => path === root || path.startsWith(`${root}/`)) || "";
    setTreeOpen((current) => ({ ...current, [root]: true }));
    setProjectName(root);
    setProjectId(root);
    setWelcome(false);
    if (entry) openFile(entry);
    setStatus(`Switched to ${root}`);
  }
  function mountSkill(title, template = "skill", rootName = "") {
    const bundle = skillProjectFiles(title, template, rootName);
    const projectLimit = studioLimits().projects;
    const ownedProjects = projects.filter((item) => item.id !== "starter").length;
    if (!projectIsOpen(bundle.root) && projectLimit != null && ownedProjects >= projectLimit) {
      setDialog("");
      setStatus(studioPlanMessage(lang, {
        zh: `当前方案最多 ${projectLimit} 个项目`,
        en: `This plan includes ${projectLimit} ${projectLimit === 1 ? "project" : "projects"}`,
      }));
      return "";
    }
    if (projectIsOpen(bundle.root)) {
      focusProject(bundle.root);
      setDialog("");
      setProjectForm({ name: "", path: "", template: "skill", location: "" });
      return bundle.root;
    }
    const next = { ...filesRef.current, ...bundle.files };
    updateFiles(next);
    setFolders((list) => [...new Set([...list, ...bundle.folders])]);
    setTreeOpen((current) => {
      const open = { ...current, "": true };
      bundle.folders.forEach((path) => { open[path] = true; });
      return open;
    });
    setProjects((list) => (list.some((item) => item.name === bundle.root) ? list : [...list, { id: bundle.root, name: bundle.root }]));
    setSampleChrome(true);
    setProjectName(bundle.root);
    setProjectId(bundle.root);
    openFile(bundle.entry);
    rememberRecent(bundle.root);
    setWelcome(false);
    setDialog("");
    setProjectForm({ name: "", path: "", template: "skill", location: "" });
    setStatus(`Opened ${bundle.root}`);
    return bundle.root;
  }
  function closeActiveProject() {
    const root = (active && active.split("/")[0]) || projectName;
    if (!root || busy) return;
    const next = { ...filesRef.current };
    Object.keys(next).forEach((path) => {
      if (path === root || path.startsWith(`${root}/`)) delete next[path];
    });
    updateFiles(next);
    setFolders((list) => list.filter((path) => path !== root && !path.startsWith(`${root}/`)));
    const remain = Object.keys(next);
    const nextActive = keepListed(next);
    setProjects((list) => list.filter((item) => item.name !== root));
    const nextRoot = nextActive.split("/")[0] || "";
    setProjectName(nextRoot);
    setProjectId(nextRoot);
    setWelcome(remain.length === 0);
    setStatus(remain.length ? `Closed ${root}` : "Project closed");
  }
  function projectLimitMessage() {
    const projectLimit = studioLimits().projects;
    const ownedProjects = projects.filter((item) => item.id !== "starter").length;
    if (projectLimit == null || ownedProjects < projectLimit) return "";
    return studioPlanMessage(lang, {
      zh: `当前方案最多 ${projectLimit} 个项目`,
      en: `This plan includes ${projectLimit} ${projectLimit === 1 ? "project" : "projects"}`,
    });
  }
  async function listLocalFolders(abs) {
    const root = FOLDER_ROOTS.find((item) => abs === item || abs.startsWith(`${item}/`));
    if (!root) return [];
    const relative = abs === root ? "." : abs.slice(root.length + 1);
    const script = "import os, json\nprint('@@DIRS@@')\nprint(json.dumps(sorted(name for name in os.listdir('.') if os.path.isdir(name) and not name.startswith('.'))))\n";
    const result = await hostCall("/api/exec", { root, cwd: relative, session: "folder-picker", command: `python3 -c ${shellQuote(script)}` });
    await hostCall("/api/exec", { action: "close", root, session: "folder-picker" });
    const raw = markedBlock(result.output, "@@DIRS@@").split("\n")[0] || "";
    if (!raw) return null;
    try {
      const names = JSON.parse(raw);
      return Array.isArray(names) ? names : [];
    } catch {
      return null;
    }
  }
  async function enterFolder(next, purpose) {
    setFolderBrowse({ purpose, path: next, dirs: [], loading: true, error: "" });
    const dirs = await listLocalFolders(next);
    const failed = dirs == null;
    setFolderBrowse((current) => (current && current.path === next ? { ...current, dirs: dirs || [], loading: false, error: failed ? (lang === "zh" || lang === "zh-Hant" ? "无法读取这个文件夹" : "Could not read that folder") : "" } : current));
  }
  function useBrowsedFolder() {
    const path = folderBrowse?.path;
    if (!path) return;
    if (folderBrowse.purpose === "save") setProjectForm((form) => ({ ...form, location: path }));
    else setDiskPath(path);
    setFolderBrowse(null);
  }
  async function pickProjectLocation() {
    if (pickingFolder) return;
    setFolderBrowse({ purpose: "save", path: "", dirs: [], loading: false, error: "" });
  }
  async function openDiskProject(root) {
    const target = String(root || "").trim();
    if (!target) return;
    const result = await hostCall("/api/open", { root: target });
    if (!result.ok) {
      setDiskPath(target);
      const outside = target.startsWith("/") && !FOLDER_ROOTS.some((root) => target === root || target.startsWith(`${root}/`));
      setStatus(outside
        ? (lang === "zh" || lang === "zh-Hant" ? "可以从主目录、/tmp、/Volumes、/opt 或 /usr/local 打开。其他位置用「系统中选择」。" : "Open a folder under your home directory, /tmp, /Volumes, /opt, or /usr/local. Use Choose on this Mac for anywhere else.")
        : (result.message || (lang === "zh" || lang === "zh-Hant" ? "无法打开这个文件夹" : "Could not open that folder")));
      return;
    }
    pickedFilesRef.current = null;
    diskRootRef.current = result.root;
    setDiskRoot(result.root);
    setDiskPath(result.root);
    updateFiles(result.files || {});
    setFolders(result.folders || []);
    const entry = Object.keys(result.files || {}).find((item) => item.endsWith("SKILL.md")) || Object.keys(result.files || {})[0] || "";
    setTabs(entry ? [entry] : []);
    setActive(entry);
    setTreeMark(entry);
    setProjectName(result.name || "project");
    setProjectId(result.name || "project");
    revealPaths(Object.keys(result.files || {}));
    rememberRecent(result.root);
    setSampleChrome(true);
    setWelcome(false);
    setDialog("");
    setStatus(lang === "zh" || lang === "zh-Hant" ? `已打开 ${result.root}` : `Opened ${result.root}`);
  }
  async function browseLocalProject() {
    if (pickingFolder) return;
    setFolderBrowse({ purpose: "open", path: "", dirs: [], loading: false, error: "" });
  }
  async function chooseSystemFolder(purpose) {
    const zh = lang === "zh" || lang === "zh-Hant";
    if (typeof window.showDirectoryPicker !== "function") {
      setStatus(zh ? "这个浏览器不能打开系统文件夹选择" : "This browser cannot open the system folder picker");
      return;
    }
    let handle;
    try {
      handle = await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (error) {
      if (error?.name === "AbortError") return;
      setStatus(error?.message || (zh ? "无法打开这个文件夹" : "Could not open that folder"));
      return;
    }
    if (purpose === "save") {
      setFolderBrowse(null);
      setStatus(zh ? "新建项目请把保存位置填成主目录或 /tmp 下的路径。系统选择用于打开已有文件夹。" : "New projects still need a path under your home folder or /tmp. Use the system picker to open an existing folder.");
      return;
    }
    const files = {};
    const folders = [];
    const handles = new Map();
    const walk = async (dir, prefix) => {
      if (Object.keys(files).length >= 400) return;
      for await (const [name, child] of dir.entries()) {
        if (!name || name.startsWith(".") || name === "node_modules" || name === ".git") continue;
        const rel = prefix ? `${prefix}/${name}` : name;
        if (child.kind === "directory") {
          folders.push(rel);
          await walk(child, rel);
        } else if (Object.keys(files).length < 400 && canReadText(name)) {
          const file = await child.getFile();
          if (file.size >= 200000) continue;
          files[rel] = await file.text();
          handles.set(rel, child);
        }
      }
    };
    await walk(handle, "");
    pickedFilesRef.current = { name: handle.name, files: handles };
    diskRootRef.current = "";
    setDiskRoot("");
    updateFiles(files);
    setFolders(folders);
    const entry = Object.keys(files).find((item) => item.endsWith("SKILL.md")) || Object.keys(files)[0] || "";
    setTabs(entry ? [entry] : []);
    setActive(entry);
    setTreeMark(entry);
    setProjectName(handle.name || "folder");
    setProjectId(handle.name || "folder");
    revealPaths(Object.keys(files));
    setSampleChrome(true);
    setWelcome(false);
    setDialog("");
    setFolderBrowse(null);
    setStatus(zh ? `已从系统选择打开 ${handle.name}。保存会写回该文件夹。` : `Opened ${handle.name} from the system picker. Save writes back to that folder.`);
  }
  function renderFolderBrowse(purpose) {
    if (!folderBrowse || folderBrowse.purpose !== purpose) return null;
    const zh = lang === "zh" || lang === "zh-Hant";
    const parent = folderBrowse.path ? folderBrowse.path.replace(/\/[^/]+$/, "") : "";
    return (
      <div className="folder-browse">
        <p>{folderBrowse.path || (zh ? "从这台电脑上的位置开始" : "Start from a location on this computer")}</p>
        <ul>
          {folderBrowse.path ? <li><button type="button" onClick={() => (FOLDER_ROOTS.includes(parent) || FOLDER_ROOTS.some((root) => parent.startsWith(`${root}/`)) ? enterFolder(parent, purpose) : setFolderBrowse({ purpose, path: "", dirs: [], loading: false, error: "" }))}>{zh ? "上一级" : "Up"}</button></li> : null}
          {!folderBrowse.path ? FOLDER_ROOTS.map((root) => <li key={root}><button type="button" onClick={() => enterFolder(root, purpose)}>{root}</button></li>) : null}
          {!folderBrowse.path ? <li><button type="button" onClick={() => chooseSystemFolder(purpose)}>{zh ? "系统中选择…" : "Choose on this Mac…"}</button></li> : null}
          {folderBrowse.dirs.map((name) => <li key={name}><button type="button" onClick={() => enterFolder(`${folderBrowse.path}/${name}`, purpose)}>{name}</button></li>)}
        </ul>
        {folderBrowse.loading ? <p>{zh ? "正在读取文件夹" : "Reading folders"}</p> : null}
        {folderBrowse.error && !folderBrowse.loading ? <p>{folderBrowse.error}</p> : null}
        <button type="button" onClick={useBrowsedFolder} disabled={!folderBrowse.path || folderBrowse.loading}>{zh ? "使用此文件夹" : "Use this folder"}</button>
      </div>
    );
  }
  function openRecentProject(item) {
    if (String(item).startsWith("/")) {
      openDiskProject(item);
      return;
    }
    if (projectIsOpen(item)) focusProject(item);
    else mountSkill(item, "skill", item);
  }
  async function confirmProjectDialog(event) {
    event.preventDefault();
    const name = projectForm.name.trim();
    if (!name || busy) return;
    const folderName = projectForm.path.trim() || name;
    const destination = projectDestination(projectForm.location, folderName);
    if (!destination) {
      mountSkill(name, projectForm.template, folderName);
      return;
    }
    const limited = projectLimitMessage();
    if (limited) {
      setStatus(limited);
      return;
    }
    const probe = await hostCall("/api/open", { root: destination });
    if (!probe.ok && !probe.missing) {
      setStatus(probe.message || studioPlanMessage(lang, { zh: "请选择这台电脑上的文件夹", en: "Choose a folder on this computer." }));
      return;
    }
    if (probe.ok && Object.keys(probe.files || {}).length) {
      setStatus(studioPlanMessage(lang, { zh: "这个文件夹里已经有文件", en: "That folder already has files." }));
      return;
    }
    const bundle = skillProjectFiles(name, projectForm.template, folderName);
    for (const [filePath, text] of Object.entries(bundle.files)) {
      const relative = filePath.startsWith(`${bundle.root}/`) ? filePath.slice(bundle.root.length + 1) : filePath;
      const written = await hostCall("/api/write", { root: destination, path: relative, text });
      if (!written.ok) {
        setStatus(written.message || studioPlanMessage(lang, { zh: "项目没有保存到磁盘", en: "Could not save the project." }));
        return;
      }
    }
    const opened = await hostCall("/api/open", { root: destination });
    if (!opened.ok) {
      setStatus(opened.message || studioPlanMessage(lang, { zh: "项目已写入，但没有打开", en: "The project was written, but it could not be opened." }));
      return;
    }
    pickedFilesRef.current = null;
    diskRootRef.current = opened.root;
    setDiskRoot(opened.root);
    updateFiles(opened.files || {});
    setFolders(opened.folders || []);
    const entry = opened.files?.["SKILL.md"] != null ? "SKILL.md" : Object.keys(opened.files || {})[0] || "";
    setTabs(entry ? [entry] : []);
    setActive(entry);
    setTreeMark(entry);
    setProjectName(opened.name || bundle.root);
    setProjectId(opened.name || bundle.root);
    setProjects((list) => (list.some((item) => item.id === (opened.name || bundle.root)) ? list : [...list, { id: opened.name || bundle.root, name: opened.name || bundle.root }]));
    revealPaths(Object.keys(opened.files || {}));
    setSampleChrome(true);
    setWelcome(false);
    setDialog("");
    setProjectForm({ name: "", path: "", template: "skill", location: "" });
    setStatus(studioPlanMessage(lang, { zh: `已创建 ${opened.root}`, en: `Created ${opened.root}` }));
  }
  function placeCaret(line, col) {
    const place = () => {
      const field = document.querySelector("textarea.editor-input");
      if (!field) return;
      const rows = field.value.split("\n");
      const index = Math.max(0, line - 1);
      const start = rows.slice(0, index).reduce((sum, row) => sum + row.length + 1, 0);
      const at = start + Math.max(0, (col || 1) - 1);
      field.focus();
      field.setSelectionRange(at, at);
      selectionRef.current = { start: at, end: at };
      const lineHeight = parseFloat(getComputedStyle(field).lineHeight) || 21;
      field.scrollTop = Math.max(0, index * lineHeight - field.clientHeight / 3);
      syncCaret(field);
    };
    requestAnimationFrame(() => requestAnimationFrame(place));
  }
  async function writeClipboard(text) {
    studioClip = String(text ?? "");
    try {
      await navigator.clipboard.writeText(studioClip);
      return "system";
    } catch {
      const node = document.createElement("textarea");
      node.value = studioClip;
      node.setAttribute("aria-hidden", "true");
      document.body.appendChild(node);
      node.select();
      const ok = document.execCommand("copy");
      node.remove();
      return ok ? "system" : "studio";
    }
  }
  async function readClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) return text;
    } catch {
      /* The page clipboard still works when the browser blocks this. */
    }
    if (studioClip) return studioClip;
    setStatus(lang === "zh" || lang === "zh-Hant" ? "没有可粘贴的内容" : "Nothing to paste");
    return null;
  }
  function replaceEditorRange(start, end, insert) {
    const previous = String(filesRef.current[active] ?? "");
    const next = `${previous.slice(0, start)}${insert}${previous.slice(end)}`;
    onEdit(next);
    setEditing(true);
    const caret = start + insert.length;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const field = document.querySelector("textarea.editor-input");
      if (!field) return;
      field.focus();
      field.setSelectionRange(caret, caret);
      syncCaret(field);
    }));
  }
  async function editClipboard(action) {
    if (!active) {
      setStatus("Open a file first");
      return;
    }
    const body = String(filesRef.current[active] ?? "");
    if (body.startsWith("data:") || ["pdf", "video", "audio", "binary"].includes(mediaKind(active, body))) {
      setStatus("This file cannot be edited as text");
      return;
    }
    const field = document.querySelector("textarea.editor-input");
    const range = field ? selectionRef.current : { start: 0, end: 0 };
    const hasRange = Boolean(field) && range.end > range.start;
    if (action === "paste") {
      const clip = await readClipboard();
      if (clip == null) return;
      if (field) replaceEditorRange(range.start, range.end, clip);
      else {
        const rows = body.replace(/\r\n/g, "\n").split("\n");
        const index = Math.min(rows.length - 1, Math.max(0, (cursorPos.ln || 1) - 1));
        const col = Math.max(0, (cursorPos.col || 1) - 1);
        const line = rows[index] || "";
        rows[index] = `${line.slice(0, col)}${clip}${line.slice(col)}`;
        const ending = body.includes("\r\n") ? "\r\n" : "\n";
        setEditing(true);
        commitFileText(rows.join(ending), "paste");
        placeCaret(index + 1, col + clip.length + 1);
      }
      setStatus("Pasted");
      return;
    }
    const copied = hasRange
      ? body.slice(range.start, range.end)
      : (body.replace(/\r\n/g, "\n").split("\n")[Math.max(0, (cursorPos.ln || 1) - 1)] || "");
    const wrote = await writeClipboard(copied);
    const inside = wrote === "studio";
    if (action === "copy") {
      const note = inside
        ? (lang === "zh" || lang === "zh-Hant" ? "已复制到工作室剪贴板" : "Copied inside Skill Studio")
        : (hasRange ? "Copied" : "Copied the current line");
      setStatus(note);
      return;
    }
    if (hasRange) replaceEditorRange(range.start, range.end, "");
    else {
      const rows = body.replace(/\r\n/g, "\n").split("\n");
      const index = Math.min(rows.length - 1, Math.max(0, (cursorPos.ln || 1) - 1));
      rows.splice(index, 1);
      const ending = body.includes("\r\n") ? "\r\n" : "\n";
      setEditing(true);
      commitFileText(rows.join(ending), "cut");
      placeCaret(Math.max(1, index + 1), 1);
    }
    setStatus(hasRange ? "Cut" : "Cut the current line");
  }
  function commitFileText(nextText, label) {
    if (!active) return false;
    const previous = filesRef.current[active] ?? "";
    if (nextText === previous) return false;
    setBaselines((map) => (map[active] != null ? map : { ...map, [active]: previous }));
    pushUndo(label);
    updateFiles({ ...filesRef.current, [active]: nextText });
    setDirty((map) => ({ ...map, [active]: true }));
    return true;
  }
  function revealFileHit(hit, query) {
    openFile(hit.path);
    setCursorPos({ ln: hit.line, col: 1 });
    const body = String(filesRef.current[hit.path] || "");
    if (!body.startsWith("data:") && !["pdf", "video", "audio", "binary"].includes(mediaKind(hit.path, body))) setEditing(true);
    revealMatch(hit.line, query);
  }
  function jumpFind() {
    const query = findText.trim();
    if (!query) return;
    if (findOpen === "files") {
      const hits = collectFileHits(filesRef.current, query);
      if (!hits.length) {
        setStatus(`No matches for ${query}`);
        return;
      }
      const current = hits.findIndex((hit) => hit.path === active && hit.line === cursorPos.ln);
      const hit = hits[(current + 1) % hits.length];
      revealFileHit(hit, query);
      setStatus(`${hit.path}:${hit.line}`);
      return;
    }
    const lines = String(filesRef.current[active] || "").replace(/\r\n/g, "\n").split("\n");
    const needle = query.toLowerCase();
    const start = Math.max(0, (cursorPos.ln || 1) - 1);
    const from = (lines[start] || "").toLowerCase().includes(needle) ? start + 1 : start;
    let index = lines.findIndex((line, lineIndex) => lineIndex >= from && line.toLowerCase().includes(needle));
    if (index < 0) index = lines.findIndex((line) => line.toLowerCase().includes(needle));
    if (index < 0) setStatus("No matches in the open file");
    else {
      setCursorPos({ ln: index + 1, col: 1 });
      setStatus(`Found on line ${index + 1}`);
      revealMatch(index + 1, query);
    }
  }
  function revealMatch(line, query) {
    const place = () => {
      const field = document.querySelector("textarea.editor-input");
      if (field) {
        const rows = field.value.split("\n");
        const index = Math.max(0, line - 1);
        const start = rows.slice(0, index).reduce((sum, row) => sum + row.length + 1, 0);
        const at = String(rows[index] || "").toLowerCase().indexOf(String(query || "").toLowerCase());
        const from = start + (at < 0 ? 0 : at);
        field.focus();
        field.setSelectionRange(from, from + (at < 0 ? 0 : String(query || "").length));
        const lineHeight = parseFloat(getComputedStyle(field).lineHeight) || 21;
        field.scrollTop = Math.max(0, index * lineHeight - field.clientHeight / 3);
        return;
      }
      document.querySelector(".code-line.is-current")?.scrollIntoView({ block: "nearest" });
    };
    requestAnimationFrame(() => requestAnimationFrame(place));
  }
  function toggleBookmark(path = active, line = cursorPos.ln) {
    if (!path || !line) return;
    setBookmarks((list) => {
      const current = list.find((item) => item.path === path && item.line === line);
      if (current) return list.filter((item) => item !== current);
      const text = String(filesRef.current[path] || "").split("\n")[line - 1] || "";
      return [...list, { path, line, text: text.trim().slice(0, 80) }];
    });
  }
  function replaceOne() {
    if (!active || !findText) return;
    const before = String(filesRef.current[active] || "");
    const ending = before.includes("\r\n") ? "\r\n" : "\n";
    const lines = before.replace(/\r\n/g, "\n").split("\n");
    const needle = findText.toLowerCase();
    let index = lines.findIndex((line, lineIndex) => lineIndex + 1 >= (cursorPos.ln || 1) && line.toLowerCase().includes(needle));
    if (index < 0) index = lines.findIndex((line) => line.toLowerCase().includes(needle));
    if (index < 0) {
      setStatus("Nothing to replace");
      return;
    }
    const line = lines[index];
    const at = line.toLowerCase().indexOf(needle);
    lines[index] = `${line.slice(0, at)}${replaceText}${line.slice(at + findText.length)}`;
    if (!commitFileText(lines.join(ending), "replace")) {
      setStatus("Nothing to replace");
      return;
    }
    setCursorPos({ ln: index + 1, col: at + replaceText.length + 1 });
    setStatus(`Replaced one match on line ${index + 1}`);
  }
  function replaceInFile() {
    if (!active || !findText) return;
    const before = String(filesRef.current[active] || "");
    const next = before.split(findText).join(replaceText);
    if (!commitFileText(next, "replace")) {
      setStatus("Nothing to replace");
      return;
    }
    setStatus(`Replaced every match in ${active.split("/").pop()}`);
  }
  function applyIndent(value) {
    const previous = indentLabel;
    setIndentLabel(value);
    if (!active || value === previous) {
      setStatus(`Indentation set to ${value}`);
      return;
    }
    const next = convertIndent(String(filesRef.current[active] || ""), previous, value);
    setStatus(commitFileText(next, "indent") ? `Converted indentation to ${value}` : `Indentation set to ${value}`);
  }
  function applyEol(value) {
    setEol(value);
    if (!active) {
      setStatus(`Line ending set to ${value}`);
      return;
    }
    const next = convertEol(String(filesRef.current[active] || ""), value);
    setStatus(commitFileText(next, "eol") ? `Converted line endings to ${value}` : `Line ending set to ${value}`);
  }
  function applyEncoding(value) {
    if (active && !fitsEncoding(filesRef.current[active], value)) {
      setStatus(`${value} cannot store every character in this file`);
      return;
    }
    setEncoding(value);
    setStatus(value === "UTF-8" ? "Encoding set to UTF-8" : `Save will write this file as ${value}`);
  }
  const barMenus = [
    ["File", [
      ["New Project", "⌘⇧N", () => setDialog("project")],
      ["Open Project", "⌘O", () => setDialog("disk")],
      ["Open Recent", "", "recent"],
      ["Load from GitHub", "", () => setDialog("github")],
      ["Save", "⌘S", () => actionsRef.current.saveFile()],
      ["Save All", "⌘⇧S", () => actionsRef.current.saveAll()],
      ["Close Project", "", () => closeActiveProject()],
      ["Exit", "⌘Q", () => { void exitStudio(); }],
    ]],
    ["Edit", [
      ["Undo", "⌘Z", () => undo()],
      ["Redo", "⌘⇧Z", () => redo()],
      ["Cut", "⌘X", () => {
        const input = document.querySelector(".term-pane.is-on input");
        if (input && document.activeElement === input && input.selectionEnd > input.selectionStart) {
          const start = input.selectionStart;
          const end = input.selectionEnd;
          void writeClipboard(termLine.slice(start, end));
          setTermLine(`${termLine.slice(0, start)}${termLine.slice(end)}`);
          requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start, start); });
          return;
        }
        void editClipboard("cut");
      }],
      ["Copy", "⌘C", () => { if (!copyTerminalText()) void editClipboard("copy"); }],
      ["Paste", "⌘V", () => { if (document.activeElement?.closest?.(".term-pane")) void pasteIntoTerminal(); else void editClipboard("paste"); }],
      ["Rename Symbol", "⇧F2", () => renameSymbol()],
      ["Extract Function", "", () => extractFunction()],
      ["Find", "⌘F", () => setFindOpen("find")],
      ["Replace", "⌘H", () => setFindOpen("replace")],
      ["Find in Files", "⌘⇧F", () => { setFindOpen("files"); setShowExplorer(true); }],
    ]],
    ["View", [
      ["Command Palette", "⌘⇧P", () => { setPalette(true); setPaletteQuery(""); setPaletteIndex(0); }],
      ["Explorer", "⌘⇧E", () => setShowExplorer((open) => !open)],
      ["Terminal", "Ctrl+`", () => openBottom("terminal")],
      ["Problems", "⌘⇧M", () => openBottom("problems")],
      ["Toggle Sidebar", "⌘B", () => setShowExplorer((open) => !open)],
      ["Toggle Panel", "⌘J", () => openBottom(bottomTab)],
      ["Full Screen", "", () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); }],
      ["Zoom In", "⌘+", () => setZoom((value) => Math.min(1.6, Math.round((value + 0.1) * 10) / 10))],
      ["Zoom Out", "⌘-", () => setZoom((value) => Math.max(0.7, Math.round((value - 0.1) * 10) / 10))],
      ["Reset Zoom", "⌘0", () => setZoom(1)],
    ]],
    ["Run", [
      ["Run Skill", "⌘Enter", () => onSubmit()],
      ["Run with Debug", "", () => startDebug()],
      ["Stop", "⌘.", () => stopStream()],
      ["Select Environment", "", () => setPythonOpen(true)],
      ["Add Conda Environment", "", () => setDialog("conda")],
    ]],
    ["Tools", [
      ["Settings", "", () => { setSettingsBox(null); setDialog("settings"); }],
      ["Python Environment Manager", "", () => setDialog("envs")],
      ["Database Connections", "", () => setDbOpen(true)],
      ["Keyboard Shortcuts", "", () => setDialog("shortcuts")],
    ]],
    ["Help", [
      ["Documentation", "", () => setDialog("docs")],
      ["Release Notes", "", () => setDialog("notes")],
      ["Report Issue", "", () => setDialog("issue")],
      ["About", "", () => setDialog("about")],
    ]],
  ];
  const paletteQueryText = paletteQuery.trim().toLowerCase();
  const paletteItems = barMenus.flatMap(([menu, items]) => items.flatMap(([label, keys, action]) => {
    if (action === "recent") return recentProjects.slice(0, 10).map((item) => [menu, `Open Recent: ${item}`, "", () => openRecentProject(item)]);
    return [[menu, label, keys, action]];
  })).filter(([, label, keys]) => !paletteQueryText || label.toLowerCase().includes(paletteQueryText) || String(keys).toLowerCase().includes(paletteQueryText));

  return (
    <div className={`app exact${theme === "white" ? " theme-white" : ""}${windowMode === "min" ? " is-min" : ""}${welcome ? " is-welcome" : ""}`} style={{ zoom }}>
      {windowMode === "closed" ? <div className="closed-screen"><div><p>Skill Studio is closed</p><button type="button" onClick={() => setWindowMode("normal")}>Reopen</button></div></div> : null}
      <header className="topbar menu-bar">
        <span className="brand-name">WealthGuide</span>
        <nav className="menu-row" aria-label="Menus">
          {barMenus.map(([menu, items]) => (
            <span className="menu-item" key={menu}>
              <button type="button" className={barMenu === menu ? "is-on" : ""} aria-expanded={barMenu === menu} aria-haspopup="menu" onClick={(event) => { event.stopPropagation(); setBarMenu((current) => (current === menu ? "" : menu)); }}>{menu}</button>
              {barMenu === menu ? (
                <div className="bar-menu" role="menu" aria-label={menu} onClick={(event) => event.stopPropagation()}>
                  {items.map(([label, keys, action]) => (
                    action === "recent" ? (
                      <div className="menu-recent" key={label}>
                        <span>{label}</span>
                        <div className="menu-sub" role="menu">
                          {recentProjects.length ? recentProjects.slice(0, 10).map((item) => (
                            <button type="button" key={item} onClick={() => { setBarMenu(""); openRecentProject(item); }}>{item}</button>
                          )) : <button type="button" disabled>No recent projects</button>}
                        </div>
                      </div>
                    ) : (
                      <button type="button" role="menuitem" key={label} onClick={() => { setBarMenu(""); action(); }}>
                        <span>{label}</span>{keys ? <kbd>{keys}</kbd> : null}
                      </button>
                    )
                  ))}
                </div>
              ) : null}
            </span>
          ))}
        </nav>
        <span className="bar-spacer" />
        <div className="header-end">
        <button type="button" className="icon-btn" aria-label={t.searchRail} aria-pressed={palette} onClick={() => { setPalette((open) => !open); setPaletteQuery(""); setPaletteIndex(0); }}><svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" d="M9.7 9.7 12.6 12.6" /></svg></button>
        <button type="button" className="icon-btn" aria-label="Notifications" onClick={(event) => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); setProblemsBox({ top: Math.round(rect.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - rect.right)) }); setProblemsOpen((open) => !open); }}><svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" d="M4.2 6.6a3.8 3.8 0 0 1 7.6 0c0 2 .5 2.9.9 3.5H3.3c.4-.6.9-1.5.9-3.5z" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" d="M6.7 12.2a1.5 1.5 0 0 0 2.6 0" /></svg></button>
        <button type="button" className="icon-btn" aria-label={t.settings} onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setSettingsBox({ top: Math.round(rect.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - rect.right)) }); setDialog("settings"); }}><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" d="M6.8 1.9h2.4l.3 1.4c.4.1.7.3 1 .5l1.3-.6 1.2 2.1-1 .8c.1.3.1.5.1.8s0 .5-.1.8l1 .8-1.2 2.1-1.3-.6c-.3.2-.6.4-1 .5l-.3 1.4H6.8l-.3-1.4a3.4 3.4 0 0 1-1-.5l-1.3.6-1.2-2.1 1-.8a2.8 2.8 0 0 1 0-1.6l-1-.8 1.2-2.1 1.3.6c.3-.2.6-.4 1-.5z" /></svg></button>
        {(() => {
          const account = users.find((item) => item.id === activeUserId);
          const signedIn = account?.provider === "google" || account?.provider === "wealthguide";
          const email = account?.email || account?.login || "";
          const label = account && email && account.name.toLowerCase() === email.toLowerCase() ? email.split("@")[0] : (account?.name || "");
          const initial = (label.trim()[0] || "W").toUpperCase();
          const studioPlanId = String(studioLimits().plan || "free").toLowerCase();
          const studioPlan = STUDIO_PLANS.find((item) => item.id === studioPlanId) || STUDIO_PLANS[0];
          const studioPlanLabel = lang === "zh" || lang === "zh-Hant" ? (studioPlanId === "free" ? "免费" : studioPlanId === "basic" ? "基础" : studioPlan.name) : studioPlan.name;
          return <div className="account-slot">
            {signedIn ? (
              <button type="button" className={`account-chip${accountMenu ? " is-on" : ""}`} aria-expanded={accountMenu} aria-haspopup="menu" aria-label={`${label}, Skill Studio ${studioPlan.name}`} onClick={(event) => { event.stopPropagation(); setAccountMenu((open) => !open); }}>
                <strong>{label}</strong>
                <span className="account-plan" data-plan={studioPlanId}>{studioPlanLabel}</span>
                <span className="avatar">{account.avatar ? <img src={account.avatar} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.replaceWith(document.createTextNode(initial)); }} /> : initial}</span>
              </button>
            ) : <button type="button" className="icon-btn" aria-label={lang === "zh" ? "登录" : "Sign in"} onClick={startUnifiedLogin}><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="2.1" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" d="M3.5 13.1c.7-2.2 2.3-3.3 4.5-3.3s3.8 1.1 4.5 3.3" /></svg></button>}
            {signedIn && accountMenu ? (
              <div className="account-menu" role="menu" onClick={(event) => event.stopPropagation()}>
                {email ? <p>{email}</p> : null}
                <button type="button" role="menuitem" onClick={signOutUnified}>{lang === "zh" || lang === "zh-Hant" ? "退出" : "Sign out"}</button>
              </div>
            ) : null}
          </div>;
        })()}
        </div>
        <input ref={localFolderRef} type="file" hidden multiple webkitdirectory="" aria-label="Open local project" onChange={async (event) => {
          const list = [...event.target.files];
          event.target.value = "";
          const next = { ...filesRef.current };
          for (const file of list) {
            const name = file.webkitRelativePath || file.name;
            if (canReadText(name)) next[name] = (await file.text()).slice(0, 8000);
          }
          updateFiles(next);
          revealPaths(Object.keys(next));
          const folder = list[0]?.webkitRelativePath?.split("/")[0];
          if (folder) {
            rememberRecent(folder);
            setProjectName(folder);
            setProjectId(folder);
            setProjects((list) => (list.some((item) => item.name === folder) ? list : [...list, { id: folder, name: folder }]));
            const entry = next[`${folder}/SKILL.md`] != null ? `${folder}/SKILL.md` : Object.keys(next).find((path) => path.startsWith(`${folder}/`));
            if (entry) openFile(entry);
          }
          setWelcome(false);
          setStatus(folder ? `Opened ${folder}` : "Opened local files");
        }} />
      </header>
      <div className="stage">
      <div className={`workspace${focusMode ? " is-focus" : ""}${showExplorer ? "" : " hide-explorer"}${showSide ? "" : " hide-agent"}`}>
        <nav className="icon-rail" aria-label="Activity" onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const width = 280;
          const height = 440;
          const left = Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8));
          const top = Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8));
          setMenu({ x: left, y: top, kind: "rail" });
        }}>
          {[
            ["files", t.filesRail],
            ["search", t.searchRail],
            ["source", t.source],
            ["extensions", t.extensions],
          ].map(([id, label]) => (
            <button key={id} type="button" className={rail === id ? "is-on" : ""} aria-label={label} aria-pressed={rail === id} onClick={() => { if (rail === id) { setRail("files"); setFileQuery(""); return; } setRail(id); setShowExplorer(true); if (id === "search") requestAnimationFrame(() => document.getElementById("file-search")?.focus()); if (id === "files") setFileQuery(""); }}>
              {id === "files" ? <svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" d="M2.2 3.4h4l1.2 1.3h6.4v8H2.2z" /></svg> : id === "search" ? <svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" d="M9.7 9.7 12.6 12.6" /></svg> : id === "source" ? <svg viewBox="0 0 16 16"><circle cx="4.6" cy="3.2" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="4.6" cy="12.8" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="11.6" cy="6.4" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" d="M4.6 4.7v6.6M6.1 3.2c2.2 0 3.2.8 4 1.8" /></svg> : <svg viewBox="0 0 16 16"><rect x="2.3" y="2.3" width="4.6" height="4.6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" /><rect x="9.1" y="2.3" width="4.6" height="4.6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" /><rect x="2.3" y="9.1" width="4.6" height="4.6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" /><rect x="9.1" y="9.1" width="4.6" height="4.6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>}
            </button>
          ))}
          <button type="button" className={`rail-github${rail === "github" ? " is-on" : ""}${github && !github.error ? " is-linked" : ""}`} aria-label={t.github} aria-pressed={rail === "github"} onClick={() => { if (rail === "github") { setRail("files"); return; } setRail("github"); setShowExplorer(true); }}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.2a6.8 6.8 0 0 0-2.15 13.24c.34.06.46-.15.46-.33v-1.16c-1.86.4-2.25-.8-2.25-.8-.3-.7-.74-.89-.74-.89-.6-.41.05-.4.05-.4.67.05.99.68.99.68.58.99 1.53.7 1.9.54.06-.42.23-.7.41-.86-1.46-.17-3-.73-3-3.26 0-.72.26-1.31.68-1.77-.07-.17-.3-.85.06-1.77 0 0 .56-.18 1.84.68a6.4 6.4 0 0 1 3.35 0c1.28-.86 1.84-.68 1.84-.68.36.92.13 1.6.06 1.77.42.46.68 1.05.68 1.77 0 2.54-1.55 3.09-3.02 3.25.24.2.45.6.45 1.22v1.81c0 .18.12.4.47.33A6.8 6.8 0 0 0 8 1.2z" /></svg>
          </button>
          <button type="button" className={`rail-end${toolsOpen ? " is-on" : ""}`} aria-label={t.settings} aria-expanded={toolsOpen} onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            setToolsBox({ left: Math.round(rect.right + 8), bottom: Math.round(window.innerHeight - rect.bottom) });
            setToolsOpen((open) => !open);
          }}>
            <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" d="M6.8 1.9h2.4l.3 1.4c.4.1.7.3 1 .5l1.3-.6 1.2 2.1-1 .8c.1.3.1.5.1.8s0 .5-.1.8l1 .8-1.2 2.1-1.3-.6c-.3.2-.6.4-1 .5l-.3 1.4H6.8l-.3-1.4a3.4 3.4 0 0 1-1-.5l-1.3.6-1.2-2.1 1-.8a2.8 2.8 0 0 1 0-1.6l-1-.8 1.2-2.1 1.3.6c.3-.2.6-.4 1-.5z" /></svg>
          </button>
          {toolsOpen ? (
            <div className="rail-tools" role="menu" aria-label={t.settings} style={toolsBox || undefined} onClick={(event) => event.stopPropagation()}>
              <button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setSettingsBox(null); setDialog("settings"); }}>{t.settings}</button>
              <button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setDialog("envs"); }}>{t.pyManager}</button>
              <button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setDbOpen(true); }}>{t.databases}</button>
              <button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setDialog("shortcuts"); }}>{t.shortcuts}</button>
            </div>
          ) : null}
        </nav>
        <section className={`explorer${narrow && drawer === "explorer" ? " is-drawer" : ""}`} aria-label={t.explorer} style={{ width: explorerW }} hidden={focusMode || (narrow && drawer !== "explorer")}>
          <div className={`pane-head${rail === "files" ? "" : " is-panel"}`}>
            <strong>{rail === "search" ? t.searchRail : rail === "source" ? t.source : rail === "extensions" ? t.extensions : rail === "github" ? t.github : t.explorer}</strong>
            {rail === "files" && skillRoots(files).length > 1 ? <em className="root-count" aria-label={`${skillRoots(files).length} projects`}>{skillRoots(files).length}</em> : null}
            {rail === "files" ? (
            <button type="button" className="icon-btn" aria-label="More actions" onClick={(event) => {
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              setTreeKind(treeKind || "file");
              setMenu({ ...placeTreeMenu(rect.left, rect.bottom + 6), path: treeMark, kind: treeKind || "file", sample: true });
            }}>···</button>
            ) : <button type="button" className="icon-btn" aria-label="Close" onClick={() => { setRail("files"); setFileQuery(""); }}>×</button>}
          </div>
          {rail === "search" ? (
            <div className="rail-view search-results">
              <input id="file-search" aria-label="Search files" placeholder={lang === "zh" || lang === "zh-Hant" ? "搜索路径和正文" : "Search paths and text"} value={fileQuery} onChange={(event) => setFileQuery(event.target.value)} />
              {(() => {
                const query = fileQuery.trim().toLowerCase();
                const hits = Object.keys(files).flatMap((path) => {
                  const body = String(files[path] || "");
                  const lineIndex = query ? body.toLowerCase().split("\n").findIndex((line) => line.includes(query)) : -1;
                  if (query && !path.toLowerCase().includes(query) && lineIndex < 0) return [];
                  const snippet = lineIndex >= 0 ? body.split("\n")[lineIndex].trim().slice(0, 80) : "";
                  return [{ path, line: lineIndex + 1, snippet }];
                });
                if (query && !hits.length) return <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "没有匹配的文件" : "No matching files"}</p>;
                return (
                  <ul>
                    {hits.map((hit) => {
                      const slash = hit.path.lastIndexOf("/");
                      const dir = slash >= 0 ? hit.path.slice(0, slash + 1) : "";
                      const base = slash >= 0 ? hit.path.slice(slash + 1) : hit.path;
                      return (
                        <li key={`${hit.path}:${hit.line}`}>
                          <button type="button" className="search-hit" onClick={() => { openFile(hit.path); if (hit.line > 0) { setCursorPos({ ln: hit.line, col: 1 }); revealMatch(hit.line, query); } }}>
                            <span className="search-path"><em>{dir}</em><strong>{base}{hit.line > 0 ? `:${hit.line}` : ""}</strong></span>
                            {hit.snippet ? <small>{hit.snippet}</small> : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                );
              })()}
            </div>
          ) : null}
          {rail === "source" ? (
            <div className="rail-view scm-view">
              <p>{gitView.branch ? `${lang === "zh" || lang === "zh-Hant" ? "分支" : "Branch"} ${gitView.branch}` : (lang === "zh" || lang === "zh-Hant" ? "更改" : "Changes")}</p>
              {gitView.graph ? (
                <div className="scm-group">
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "分支图" : "Graph"}</h4>
                  <pre className="scm-graph">{gitView.graph}</pre>
                </div>
              ) : null}
              {(gitView.branches || []).length ? (
                <div className="scm-group">
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "分支" : "Branches"}</h4>
                  <ul className="scm-log">{gitView.branches.map((item) => (
                    <li key={item.name} className={item.current ? "is-current scm-branch" : "scm-branch"}>
                      <span>{item.current ? "* " : ""}{item.name}</span>
                      {item.current ? null : <button type="button" onClick={() => gitBranchAction(item.name, "checkout")}>{lang === "zh" || lang === "zh-Hant" ? "检出" : "Checkout"}</button>}
                      {item.current ? null : <button type="button" onClick={() => gitBranchAction(item.name, "merge")}>{lang === "zh" || lang === "zh-Hant" ? "合并" : "Merge"}</button>}
                      {item.current ? null : <button type="button" onClick={() => gitBranchAction(item.name, "rebase")}>{lang === "zh" || lang === "zh-Hant" ? "变基" : "Rebase"}</button>}
                    </li>
                  ))}</ul>
                </div>
              ) : null}
              {gitView.log ? (
                <div className="scm-group">
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "历史" : "History"}</h4>
                  <ul className="scm-log">{gitView.log.split("\n").filter(Boolean).map((line) => {
                    const match = line.match(/^([0-9a-f]{4,40})\s+(.*)$/);
                    if (!match) return <li key={line}>{line}</li>;
                    return <li key={match[1]}><button type="button" onClick={() => showCommit(match[1])}>{match[1]} {match[2]}</button></li>;
                  })}</ul>
                  {gitView.commitStat ? <pre className="scm-diff">{gitView.commitStat}</pre> : null}
                </div>
              ) : null}
              {(gitView.entries || []).some((item) => item.conflict) || Object.keys(files).some((path) => /^<<<<<<<|(\n<<<<<<<)/.test(String(files[path] || ""))) ? (
                <div className="scm-group">
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "冲突" : "Conflicts"}</h4>
                  {[...new Set([...(gitView.entries || []).filter((item) => item.conflict).map((item) => item.path), ...Object.keys(files).filter((path) => /^<<<<<<<|(\n<<<<<<<)/.test(String(files[path] || "")))])].map((path) => (
                    <article className="review-file" key={`conflict-${path}`}>
                      <header>
                        <button type="button" onClick={() => openFile(path)}><span className="review-name">{path}</span></button>
                        <button type="button" onClick={() => applyConflictChoice(path, "ours")}>{lang === "zh" || lang === "zh-Hant" ? "保留当前" : "Keep current"}</button>
                        <button type="button" onClick={() => applyConflictChoice(path, "theirs")}>{lang === "zh" || lang === "zh-Hant" ? "保留传入" : "Keep incoming"}</button>
                        <button type="button" onClick={() => applyConflictChoice(path, "both")}>{lang === "zh" || lang === "zh-Hant" ? "保留两边" : "Keep both"}</button>
                      </header>
                    </article>
                  ))}
                </div>
              ) : null}
              {(gitView.entries || []).some((item) => item.staged) ? (
                <div className="scm-group">
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "已暂存" : "Staged"}</h4>
                  {(gitView.entries || []).filter((item) => item.staged).map((item) => (
                    <div className={`scm-file${scmPath === item.path ? " is-on" : ""}`} key={`staged-${item.path}`}>
                      <button type="button" onClick={() => { setScmPath(item.path); openFile(item.path); }}><i>{item.code.trim()}</i><span>{item.path}</span></button>
                      <button type="button" onClick={() => gitIndex(item.path, "unstage")}>{lang === "zh" || lang === "zh-Hant" ? "取消暂存" : "Unstage"}</button>
                    </div>
                  ))}
                </div>
              ) : null}
              {(gitView.entries || []).some((item) => item.unstaged) ? (
                <div className="scm-group">
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "更改" : "Changes"}</h4>
                  {(gitView.entries || []).filter((item) => item.unstaged).map((item) => (
                    <div className={`scm-file${scmPath === item.path ? " is-on" : ""}`} key={`change-${item.path}`}>
                      <button type="button" onClick={() => { setScmPath(item.path); openFile(item.path); }}><i>{item.code.trim()}</i><span>{item.path}</span></button>
                      <button type="button" onClick={() => gitIndex(item.path, "stage")}>{lang === "zh" || lang === "zh-Hant" ? "暂存" : "Stage"}</button>
                    </div>
                  ))}
                </div>
              ) : null}
              {Object.keys(dirty).some((path) => dirty[path]) ? (
                Object.keys(dirty).filter((path) => dirty[path]).map((path) => {
                  const diff = diffLines(baselines[path] ?? "", files[path] ?? "");
                  return (
                    <article className="review-file" key={path}>
                      <header>
                        <button type="button" onClick={() => openFile(path)}><span className="review-name">{path}</span></button>
                        <span className="review-count"><b className="is-add">+{diff.adds}</b> <b className="is-del">-{diff.dels}</b></span>
                        {baselines[path] != null ? <button type="button" onClick={() => revertEditorChange(path)}>{lang === "zh" || lang === "zh-Hant" ? "还原" : "Revert"}</button> : null}
                      </header>
                      <pre className="review-lines">{reviewHunks(diff.rows).map((row, index) => <div className={`review-line is-${row.kind}`} key={`${path}-${index}`}>{(row.kind === "add" ? "+ " : row.kind === "del" ? "- " : "  ")}{row.text}</div>)}</pre>
                    </article>
                  );
                })
              ) : (gitView.entries || []).length ? null : <p>{lang === "zh" || lang === "zh-Hant" ? "没有更改" : "No changes"}</p>}
              {(() => {
                const picked = (gitView.entries || []).some((item) => item.path === scmPath) ? scmPath : (gitView.entries || [])[0]?.path;
                const lines = gitFileLines(gitView.diff, picked);
                if (!lines.length) return null;
                return <pre className="scm-diff">{lines.map((line, index) => {
                  const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "same";
                  return <div className={`is-${kind}`} key={`${index}:${line.slice(0, 24)}`}>{line || " "}</div>;
                })}</pre>;
              })()}
              <label className="scm-remote">Remote<input aria-label="Git remote" value={gitRemoteUrl} placeholder="https://github.com/owner/repo.git" onChange={(event) => setGitRemoteUrl(event.target.value)} /></label>
              <label className="scm-remote">{lang === "zh" || lang === "zh-Hant" ? "提交说明" : "Message"}<input aria-label="Commit message" value={commitMessage} placeholder={lang === "zh" || lang === "zh-Hant" ? "这次改动做了什么" : "What this change does"} onChange={(event) => setCommitMessage(event.target.value)} /></label>
              <div className="scm-actions">
                <button type="button" onClick={recordCommit}>{lang === "zh" || lang === "zh-Hant" ? "提交" : "Commit"}</button>
                <button type="button" onClick={() => gitRemote("pull")}>{lang === "zh" || lang === "zh-Hant" ? "拉取" : "Pull"}</button>
                <button type="button" onClick={() => gitRemote("push")}>{lang === "zh" || lang === "zh-Hant" ? "推送" : "Push"}</button>
                <button type="button" onClick={() => gitStash("push")}>{lang === "zh" || lang === "zh-Hant" ? "贮藏" : "Stash"}</button>
                <button type="button" onClick={() => gitStash("pop")}>{lang === "zh" || lang === "zh-Hant" ? "恢复贮藏" : "Restore stash"}</button>
              </div>
              {diffHunks(gitView.worktree, (gitView.entries || []).some((item) => item.path === scmPath) ? scmPath : (gitView.entries || [])[0]?.path).map((hunk, index) => {
                const file = (gitView.entries || []).some((item) => item.path === scmPath) ? scmPath : (gitView.entries || [])[0]?.path;
                return (
                  <div className="scm-hunk" key={`${file}:${hunk.header}`}>
                    <button type="button" onClick={() => stageHunk(file, index)}>{lang === "zh" || lang === "zh-Hant" ? "暂存这段" : "Stage hunk"}</button>
                    <pre className="scm-diff">{hunk.lines.map((line, lineIndex) => {
                      const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "same";
                      return <div className={`is-${kind}`} key={`${lineIndex}:${line.slice(0, 24)}`}>{line || " "}</div>;
                    })}</pre>
                  </div>
                );
              })}
              {localCommits.length ? <ul>{localCommits.map((item) => <li key={item.id}><span>{item.at} · {item.paths.length} files</span></li>)}</ul> : null}
            </div>
          ) : null}
          {rail === "extensions" ? (
            <div className="rail-view ext-market">
              <input aria-label={lang === "zh" || lang === "zh-Hant" ? "搜索扩展" : "Search extensions"} placeholder={lang === "zh" || lang === "zh-Hant" ? "搜索已安装的插件，或到市场上搜索" : "Filter installed plugins, or search the marketplace"} value={extQuery} onChange={(event) => setExtQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") searchMarket(); }} />
              <div className="scm-actions"><button type="button" onClick={searchMarket} disabled={marketBusy}>{marketBusy ? (lang === "zh" || lang === "zh-Hant" ? "正在搜索" : "Searching") : (lang === "zh" || lang === "zh-Hant" ? "搜索 VS Code 市场" : "Search VS Code Marketplace")}</button></div>
              {marketHits.length ? (
                <div>
                  <h4>{lang === "zh" || lang === "zh-Hant" ? "VS Code 市场" : "VS Code Marketplace"}</h4>
                  <ul>{marketHits.map((hit) => (
                    <li className="ext-row" key={`${hit.namespace}.${hit.name}`}>
                      <span className="ext-copy"><strong>{hit.displayName}</strong><em>{hit.namespace}.{hit.name}{hit.version ? ` · ${hit.version}` : ""}</em>{hit.description ? <small>{hit.description}</small> : null}</span>
                      <span className="ext-actions"><button type="button" disabled={marketBusy || Boolean(installingId)} onClick={() => { if (window.parent !== window) requestInstall(`${hit.namespace}.${hit.name}`); else void addMarketExtension(hit); }}>{installingId === `${hit.namespace}.${hit.name}` || marketBusy ? (lang === "zh" || lang === "zh-Hant" ? "正在安装" : "Installing") : (window.parent !== window ? (lang === "zh" || lang === "zh-Hant" ? "安装到编辑器" : "Install in editor") : (lang === "zh" || lang === "zh-Hant" ? "安装到页面" : "Install in page"))}</button></span>
                    </li>
                  ))}</ul>
                </div>
              ) : null}
              <div>
                <h4>{lang === "zh" || lang === "zh-Hant" ? "编辑器视图" : "Editor views"}</h4>
                {shownEditorViews === null ? <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "正在读取已安装扩展的视图。" : "Checking installed extensions…"}</p> : shownEditorViews.length ? (
                  <ul>{shownEditorViews.filter((view) => !extQuery.trim() || `${view.name} ${view.extensionName} ${view.container}`.toLowerCase().includes(extQuery.trim().toLowerCase())).map((view) => (
                    <li className="ext-row" key={`${view.extensionName}:${view.id}`}>
                      <span className="ext-copy"><strong>{view.name}</strong><em className="ext-meta">{view.extensionName}{view.container ? ` · ${view.container}` : ""}</em></span>
                      <span className="ext-actions">{(() => {
                        const owner = (hostExtensions || []).find((item) => (view.extensionId && item.id === view.extensionId) || item.name === view.extensionName);
                        return owner?.icon ? <img className="ext-icon ext-mark" alt="" src={owner.icon} /> : <svg className="ext-icon ext-mark is-fallback" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M6.2 1.4a1.4 1.4 0 0 1 1.4 1.4v.6h1.1c.7 0 1.2.6 1.2 1.2v1.1h.6a1.4 1.4 0 1 1 0 2.8h-.6v1.1c0 .7-.5 1.2-1.2 1.2H7.6v.6a1.4 1.4 0 1 1-2.8 0v-.6H3.7c-.7 0-1.2-.5-1.2-1.2V8.5h-.6a1.4 1.4 0 1 1 0-2.8h.6V4.6c0-.7.5-1.2 1.2-1.2h1.1v-.6a1.4 1.4 0 0 1 1.4-1.4z" /></svg>;
                      })()}<button type="button" onClick={() => requestEmbed(view)}>{lang === "zh" || lang === "zh-Hant" ? "打开" : "Open"}</button></span>
                    </li>
                  ))}</ul>
                ) : <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "已安装的扩展没有注册视图。" : "No installed extension registered a view."}</p>}
              </div>
              <div>
                <h4>{lang === "zh" || lang === "zh-Hant" ? "本机已安装" : "On this computer"}</h4>
                <p className="muted">{hostExtensions ? (lang === "zh" || lang === "zh-Hant" ? "这里是当前 VS Code 窗口里的插件。市场上点安装后，由 VS Code 安装并启用。匹配到的插件会成为当前文件的编辑器，命令作用在这个文件上。打开会把它的界面嵌到编辑器下方。" : "These are the plugins in this VS Code window. Install from the marketplace asks VS Code to install and enable it. A matching plugin becomes the editor for the open file, and its commands receive that file. Open embeds its interface under the editor.") : (lang === "zh" || lang === "zh-Hant" ? "这里列出 Cursor 和 VS Code 里已安装的插件。隐藏只影响本页视图。页内运行会连接 SSH 主机；这个文件夹的开发容器如果还没运行，页面会启动它。扩展页面在编辑区打开。" : "These are the plugins installed in Cursor and VS Code. Hide only affects views in this page. Run in page connects an SSH host, and starts this folder's dev container when it is not already running. An extension page opens in the editor.")}</p>
                <input aria-label={lang === "zh" || lang === "zh-Hant" ? "SSH 主机" : "SSH host"} placeholder={lang === "zh" || lang === "zh-Hant" ? "SSH 主机，例如 dev.local" : "SSH host, for example dev.local"} value={sshHost} onChange={(event) => setSshHost(event.target.value.slice(0, 80))} />
                {localRun?.note ? <p className="muted">{localRun.note}</p> : null}
                {pageView && window.parent === window ? (
                  <div className="ext-page-view">
                    <strong>{pageView.name}</strong>
                    <em>{pageView.extensionName}{pageView.container ? ` · ${pageView.container}` : ""}</em>
                    <p>{pluginSurface?.page ? (lang === "zh" || lang === "zh-Hant" ? "扩展页面由本页承载，显示在编辑区。" : "This page hosts the extension view in the editor.") : (lang === "zh" || lang === "zh-Hant" ? "这个视图显示在编辑区。下面可以直接打开文件。" : "This view is shown in the editor. Files below open directly.")}</p>
                    {remoteFiles.length ? <ul className="scm-log">{remoteFiles.map((path) => <li key={path}><button type="button" onClick={() => { void openRemoteFile(path); }}>{path}</button></li>)}</ul> : null}
                    <ul className="scm-log">{Object.keys(files).filter((path) => typeof files[path] === "string" && !String(files[path]).startsWith("data:")).sort().slice(0, 24).map((path) => <li key={path}><button type="button" onClick={() => { setPluginSurface(null); openFile(path); }}>{path}</button></li>)}</ul>
                    <button type="button" onClick={() => releaseEmbed(pageView)}>{lang === "zh" || lang === "zh-Hant" ? "关闭" : "Close"}</button>
                    {(localRun?.commands || []).map((command) => <button type="button" key={command} onClick={() => localSandboxRef.current?.run(command)}>{command}</button>)}
                  </div>
                ) : null}
                {listedExtensions === null ? <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "正在读取本机插件。" : "Checking plugins on this computer…"}</p> : listedExtensions.length ? (
                  <ul>{listedExtensions.filter((item) => !extQuery.trim() || `${item.name} ${item.id} ${item.detail}`.toLowerCase().includes(extQuery.trim().toLowerCase())).map((item) => {
                    const hidden = hiddenLocalExt.has(item.name);
                    return (
                      <li className="ext-row" key={item.id}>
                        <span className="ext-copy">{item.icon ? <img className="ext-icon" alt="" src={item.icon} /> : <svg className="ext-icon is-fallback" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M6.2 1.4a1.4 1.4 0 0 1 1.4 1.4v.6h1.1c.7 0 1.2.6 1.2 1.2v1.1h.6a1.4 1.4 0 1 1 0 2.8h-.6v1.1c0 .7-.5 1.2-1.2 1.2H7.6v.6a1.4 1.4 0 1 1-2.8 0v-.6H3.7c-.7 0-1.2-.5-1.2-1.2V8.5h-.6a1.4 1.4 0 1 1 0-2.8h.6V4.6c0-.7.5-1.2 1.2-1.2h1.1v-.6a1.4 1.4 0 0 1 1.4-1.4z" /></svg>}<span><strong>{item.name}</strong><em>{item.id}{item.version ? ` · ${item.version}` : ""}</em>{item.detail ? <small>{item.detail}</small> : null}{item.enabled === false ? <small>{lang === "zh" || lang === "zh-Hant" ? "未启用" : "Disabled"}</small> : null}{localLangs.filter((language) => language.owner === item.name).length ? <small>{localLangs.filter((language) => language.owner === item.name).map((language) => `${language.id} ${language.extensions.join(" ")}`).join(" · ")}</small> : null}</span></span>
                        <span className="ext-actions">{hostExtensions && item.enabled === false ? <button type="button" disabled={Boolean(installingId)} onClick={() => requestInstall(item.id)}>{installingId === item.id ? (lang === "zh" || lang === "zh-Hant" ? "正在启用" : "Enabling") : (lang === "zh" || lang === "zh-Hant" ? "启用" : "Enable")}</button> : null}{hostExtensions && item.enabled !== false ? (item.commands || []).map((command) => <button type="button" key={command.id} onClick={() => runPluginCommand(command.id)}>{command.title}</button>) : !hostExtensions && item.entry ? <button type="button" onClick={() => runLocalPlugin(item)}>{lang === "zh" || lang === "zh-Hant" ? "页内运行" : "Run in page"}</button> : null}<button type="button" aria-pressed={!hidden} onClick={() => setHiddenLocalExt((current) => {
                          const next = new Set(current);
                          if (next.has(item.name)) next.delete(item.name);
                          else next.add(item.name);
                          localStorage.setItem("skill-studio-local-ext", JSON.stringify([...next]));
                          return next;
                        })}>{hidden ? (lang === "zh" || lang === "zh-Hant" ? "显示" : "Show") : (lang === "zh" || lang === "zh-Hant" ? "隐藏" : "Hide")}</button></span>
                      </li>
                    );
                  })}</ul>
                ) : <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "没有读到本机插件。" : "No plugins found on this computer."}</p>}
              </div>
              {[["installed", lang === "zh" || lang === "zh-Hant" ? "已安装" : "Installed"], ["available", lang === "zh" || lang === "zh-Hant" ? "可安装" : "Available"]].map(([section, title]) => {
                const query = extQuery.trim().toLowerCase();
                const catalog = extensions.filter((item) => {
                  const installed = item.installed !== false;
                  if (section === "installed" ? !installed : installed) return false;
                  return !query || `${item.name} ${item.detail}`.toLowerCase().includes(query);
                });
                if (!catalog.length) return null;
                return (
                  <div key={section}>
                    <h4>{title}</h4>
                    <ul>{catalog.map((item) => {
                      const on = item.on !== false && item.installed !== false;
                      return (
                        <li className="ext-row" key={item.id}>
                          <span className="ext-copy"><strong>{item.name}</strong>{item.detail ? <small>{item.detail}</small> : null}</span>
                          <span className="ext-actions">{section === "available" ? <button type="button" onClick={() => setExtensions((list) => list.map((entry) => entry.id === item.id ? { ...entry, installed: true, on: true } : entry))}>{lang === "zh" || lang === "zh-Hant" ? "安装" : "Install"}</button> : <><button type="button" aria-pressed={on} onClick={() => setExtensions((list) => list.map((entry) => entry.id === item.id ? { ...entry, on: !entry.on } : entry))}>{on ? "Disable" : "Enable"}</button><button type="button" onClick={() => setExtensions((list) => list.map((entry) => entry.id === item.id ? { ...entry, installed: false, on: false } : entry))}>{lang === "zh" || lang === "zh-Hant" ? "移除" : "Remove"}</button></>}</span>
                          {(item.commands || []).length ? <span className="ext-commands">{item.commands.map((command) => <button type="button" key={command} onClick={() => runMarketCommand(item.id, command)}>{command}</button>)}</span> : null}
                        </li>
                      );
                    })}</ul>
                  </div>
                );
              })}
              <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "从 Open VSX 安装会下载扩展包。入口脚本在页面沙箱里。语言服务和调试使用本机打开的文件夹。页内运行会连接 SSH 主机；这个文件夹的开发容器如果还没运行，页面会启动它。" : "Installing from Open VSX downloads the package. The entry script stays in the page sandbox. Language service and debugging use the folder open on this computer. Run in page connects an SSH host, and starts this folder's dev container when it is not already running."}</p>
            </div>
          ) : null}
          {rail === "github" ? (
            <div className="rail-view github-connect">
              <div className="github-form">
                <form onSubmit={(event) => { setGitBranch(""); connectGithub(event); }}>
                  <label>Repository<input aria-label="GitHub repository" value={repoInput} placeholder="owner/name" onChange={(event) => setRepoInput(event.target.value)} /></label>
                  <label>Token<input aria-label="GitHub token, this page only" type="password" autoComplete="off" spellCheck="false" value={token} placeholder="Optional, this page only" onChange={(event) => setToken(event.target.value)} /></label>
                  <button type="submit" disabled={gitBusy || !repoInput.trim()}>{gitBusy ? "Connecting…" : "Connect"}</button>
                </form>
                <p className="muted">The token stays on this page and is not saved.</p>
              </div>
              {github && !github.error ? (
                <>
                  <p className="github-account">{github.owner}/{github.name}</p>
                  <label className="model-label">Branch
                    <select aria-label="Branch" value={gitBranch} onChange={(event) => { setGitBranch(event.target.value); connectGithub(null, event.target.value); }}>
                      {github.branches.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <p>{repoFiles.length} files{github.truncated ? " (tree truncated)" : ""}</p>
                  {github.skills.length ? (
                    <ul className="skill-picks">
                      {github.skills.map((skill) => (
                        <li key={skill.skillPath}><span>{skill.name}</span><button type="button" onClick={() => openRemoteSkill(skill)} disabled={gitBusy || busy}>Open</button></li>
                      ))}
                    </ul>
                  ) : <p className="muted">No skill folder in this repository.</p>}
                  <button type="button" className="is-quiet" onClick={() => { setGithub(null); setToken(""); setStatus("GitHub disconnected"); }}>Disconnect</button>
                </>
              ) : null}
              {github?.error ? <p className="fail">{github.error}</p> : null}
            </div>
          ) : null}
          <div className="tree" role="tree" data-file-count={Object.keys(files).length} hidden={rail !== "files"} onContextMenu={(event) => {
            if (!sampleChrome || event.target.closest(".tree-file, .tree-dir, .tree-inline")) return;
            event.preventDefault();
            setMenu({ ...placeTreeMenu(event.clientX, event.clientY), path: treeMark, kind: treeKind || "file", sample: true });
          }}>
            {sampleChrome ? (
              <SkillTree
                files={files}
                folders={folders}
                active={treeMark}
                selectedDir={treeKind === "dir" ? treeMark : ""}
                openMap={treeOpen}
                prompt={treePrompt}
                dropTarget={dropTarget}
                query={fileQuery}
                onToggle={(path) => setTreeOpen((current) => ({ ...current, [path]: !current[path] }))}
                onOpen={(path) => { setTreeKind("file"); setTreeMark(path); openFile(path); }}
                onSelectDir={(path) => { setTreeKind("dir"); setTreeMark(path); }}
                onMenu={(event, path, kind) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setTreeKind(kind);
                  setTreeMark(path);
                  setMenu({ ...placeTreeMenu(event.clientX, event.clientY), path, kind, sample: true });
                }}
                onPromptChange={(value) => setTreePrompt((current) => (current ? { ...current, value } : current))}
                onPromptCommit={commitTreePrompt}
                onPromptCancel={() => setTreePrompt(null)}
                onDropPath={moveEntry}
                setDropTarget={setDropTarget}
              />
            ) : (
            projects.map((project) => {
              const open = expanded.has(`project:${project.id}`);
              const projectFiles = project.id === projectId ? files : libraryRef.current.get(project.id)?.files || {};
              const paths = Object.keys(projectFiles);
              return (
                <div key={project.id} className="project-root">
                  <button
                    type="button"
                    className={`tree-dir is-project${project.id === projectId ? " is-current" : ""}`}
                    aria-expanded={open}
                    onClick={() => {
                      if (project.id !== projectId) {
                        setExpanded((current) => new Set(current).add(`project:${project.id}`));
                        switchProject(project.id);
                        return;
                      }
                      toggleExpanded(`project:${project.id}`);
                    }}
                  >
                    <Chevron open={open} />
                    <span>{project.name}</span>
                  </button>
                  {open ? (
                    paths.length === 0 ? (
                      <p className="empty-tree">Waiting for the first file</p>
                    ) : (
                      <FolderBranch
                        node={indexTree(paths)}
                        projectId={project.id}
                        activeProject={projectId}
                        active={active}
                        writing={writing}
                        expanded={expanded}
                        onToggle={toggleExpanded}
                        onOpen={openProjectFile}
                        onMenu={onFileMenu}
                        depth={1}
                      />
                    )
                  ) : null}
                </div>
              );
            })
            )}
          </div>
          <div className="explorer-notes" hidden={rail !== "files"}>
            <div className="note-tabs" role="tablist">
              {["outline", "timeline", "bookmarks"].map((id) => (
                <button key={id} type="button" role="tab" aria-selected={noteTab === id} className={noteTab === id ? "is-on" : ""} onClick={() => setNoteTab(id)}>{t[id]}</button>
              ))}
            </div>
            {noteTab === "outline" && outlineItems(active, files[active]).length ? (
              <ul className="note-list">
                {outlineItems(active, files[active]).map((item) => (
                  <li key={`${item.line}-${item.text}`}><button type="button" onClick={() => { openFile(active); setCursorPos({ ln: item.line, col: 1 }); revealMatch(item.line, ""); }}>{item.text}</button></li>
                ))}
              </ul>
            ) : noteTab === "timeline" && log.length ? (
              <ul className="note-list">
                {log.slice(-8).map((item) => <li key={item.id}><button type="button" onClick={() => item.path && files[item.path] != null && openFile(item.path)}>{item.at} {item.text}</button></li>)}
              </ul>
            ) : noteTab === "timeline" && ready.steps.length ? (
              <div className="note-marks">
                <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "技能步骤。运行后这里会换成真实记录。" : "Skill steps. A run replaces these with the real record."}</p>
                <ul className="note-list">
                  {ready.steps.map((step, index) => (
                    <li key={step.id}><button type="button" onClick={() => { if (step.path && files[step.path] != null) { openFile(step.path); setCursorPos({ ln: step.line || 1, col: 1 }); } }}>{index + 1}. {step.title}{step.path ? <small>{step.path.split("/").pop()}</small> : null}</button></li>
                  ))}
                </ul>
              </div>
            ) : noteTab === "bookmarks" ? (
              <div className="note-marks">
                <button type="button" disabled={!active} onClick={() => toggleBookmark(active, cursorPos.ln)}>{bookmarks.some((item) => item.path === active && item.line === cursorPos.ln) ? (lang === "zh" || lang === "zh-Hant" ? "取消书签" : "Remove bookmark") : (lang === "zh" || lang === "zh-Hant" ? "标记当前行" : "Bookmark this line")}</button>
                {bookmarks.length ? (
                  <ul className="note-list">
                    {bookmarks.map((item) => (
                      <li key={`${item.path}:${item.line}`}><button type="button" onClick={() => { openFile(item.path); setCursorPos({ ln: item.line, col: 1 }); revealMatch(item.line, item.text); }}>{item.path.split("/").pop()}:{item.line}<small>{item.text}</small></button></li>
                    ))}
                  </ul>
                ) : (
                  <div className="note-empty">
                    <strong>{lang === "zh" || lang === "zh-Hant" ? "还没有书签。" : "No bookmarks yet."}</strong>
                    <span>{lang === "zh" || lang === "zh-Hant" ? "打开文件后，标记当前行。" : "Open a file, then bookmark the current line."}</span>
                  </div>
                )}
              </div>
            ) : (
            <div className="note-empty">
              {noteTab === "timeline" ? <svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M8 2.4a5.6 5.6 0 1 1 0 11.2A5.6 5.6 0 0 1 8 2.4zM8 5v3.2l2 1.2" /></svg> : <svg viewBox="0 0 16 16"><path fill="currentColor" d="M3 3.5h10v1.3H3zm0 3.8h10v1.3H3zm0 3.8h7v1.3H3z" /></svg>}
              <strong>{noteTab === "timeline" ? (lang === "zh" || lang === "zh-Hant" ? "还没有步骤。" : "No steps yet.") : (lang === "zh" || lang === "zh-Hant" ? "还没有大纲。" : "No outline yet.")}</strong>
              <span>{noteTab === "timeline" ? (lang === "zh" || lang === "zh-Hant" ? "在 skill.yaml 写 steps，或在 SKILL.md 写标题。" : "Add steps in skill.yaml, or headings in SKILL.md.") : (lang === "zh" || lang === "zh-Hant" ? "打开文件后可以看到大纲。" : "Open a file to see its outline.")}</span>
            </div>
            )}
          </div>
          {addOpen || renamePath ? (
          <div className="explorer-forms">
          <form className="new-file" onSubmit={createNamedProject}>
            <input aria-label="New project name" value={newProjectName} placeholder="Name" onChange={(event) => setNewProjectName(event.target.value)} disabled={busy} />
            <button type="submit" disabled={busy || !newProjectName.trim()}>
              New project
            </button>
          </form>
          {renamePath ? (
            <form className="new-file" onSubmit={renameFile}>
              <input aria-label="Rename file" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
              <button type="submit">Rename</button>
              <button type="button" onClick={() => setRenamePath("")}>Cancel</button>
            </form>
          ) : null}
          <form className="new-file" onSubmit={createFile}>
            <input aria-label="New file path" value={newPath} placeholder="scripts/check.py" onChange={(event) => setNewPath(event.target.value)} disabled={busy} />
            <button type="submit" disabled={busy || !newPath.trim()}>
              New file
            </button>
          </form>
          </div>
          ) : null}
        </section>
        <div className="splitter" hidden={focusMode} role="separator" aria-orientation="vertical" aria-label="Resize explorer" onPointerDown={(event) => dragPane("explorer", event)} />
        <section className={`editor${active ? "" : " is-welcome"}`} aria-label="Editor">
          <div className="tabs" role="tablist" aria-label="Open files">
            {tabs.map((path) => (
              <span key={path} className={`${path === active ? "tab is-active" : "tab"}${dirty[path] ? " is-dirty" : ""}`} draggable onDragStart={(event) => event.dataTransfer.setData("text/tab", path)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                const from = event.dataTransfer.getData("text/tab");
                if (!from || from === path) return;
                setTabs((current) => {
                  const next = current.filter((item) => item !== from);
                  next.splice(Math.max(0, next.indexOf(path)), 0, from);
                  return next;
                });
              }}>
                <button type="button" role="tab" aria-selected={path === active} onClick={() => openFile(path)}>
                  <Glyph kind={fileKind(path.split("/").pop())} />
                  {path.split("/").pop()}
                  {dirty[path] ? <i className="dirty-dot" aria-label="Unsaved" /> : null}
                </button>
                <button type="button" className="tab-close" aria-label={`Close ${path}`} onClick={() => closeTab(path)}>
                  ×
                </button>
              </span>
            ))}
            <button type="button" className="tab-add" aria-label="New file" onClick={() => startTreePrompt("file")}>
              +
            </button>
          </div>
          {active ? <nav className="file-crumb" aria-label="Breadcrumb">
            {active.split("/").filter(Boolean).map((part, index, all) => (
              <span key={`${part}-${index}`}>
                {index ? <span className="crumb-sep">/</span> : null}
                <button type="button" onClick={() => {
                  if (index === all.length - 1) openFile(active);
                  else { const dir = all.slice(0, index + 1).join("/"); setTreeKind("dir"); setTreeMark(dir); setTreeOpen((current) => ({ ...current, [dir]: true })); }
                }}>{part}</button>
              </span>
            ))}
          </nav> : null}
          <div className="editor-bar">
            <span className="path">{active || (lang === "zh" || lang === "zh-Hant" ? "欢迎" : "Welcome")}</span>
            <span className="editor-actions">
              <label className="model-label">
                View
                <select aria-label="Diff" value={diffMode} onChange={(event) => setDiffMode(event.target.value)}>
                  <option value="file">File</option>
                  <option value="side">Side by side</option>
                  <option value="inline">Inline</option>
                </select>
              </label>
              <button type="button" title="Double-click the file to edit" onClick={() => setEditing((value) => !value)} disabled={busy || !active || diffMode !== "file" || !textFileEditable(active, content)}>
                {editing && !busy ? "Read" : "Edit"}
              </button>
              <button type="button" onClick={() => {
                if (splitPath) {
                  setSplitPath("");
                  return;
                }
                const other = tabs.find((path) => path !== active && textFileEditable(path, files[path])) || orderedPaths(Object.keys(files)).find((path) => path !== active && textFileEditable(path, files[path])) || "";
                if (!other) {
                  setStatus(lang === "zh" || lang === "zh-Hant" ? "没有可以并排打开的文本文件" : "No other text file to split");
                  return;
                }
                setSplitPath(other);
              }} disabled={!active || !textFileEditable(active, content)}>
                {splitPath ? (lang === "zh" || lang === "zh-Hant" ? "关闭分屏" : "Close split") : (lang === "zh" || lang === "zh-Hant" ? "分屏" : "Split")}
              </button>
              <button type="button" onClick={() => toggleBookmark(active, cursorPos.ln)} disabled={!active}>
                {bookmarks.some((item) => item.path === active && item.line === cursorPos.ln) ? (lang === "zh" || lang === "zh-Hant" ? "已标记" : "Bookmarked") : (lang === "zh" || lang === "zh-Hant" ? "书签" : "Bookmark")}
              </button>
              <button type="button" onClick={() => gateAction("test")} disabled={busy || !active}>
                Test
              </button>
              <button type="button" onClick={exportTree} disabled={!Object.keys(files).length}>
                Export
              </button>
              <button type="button" className="run-button" onClick={() => gateAction("run")} disabled={busy && !run?.streaming}>
                Run
              </button>
            </span>
          </div>
          {findOpen ? (
            <form className="find-bar" onSubmit={(event) => { event.preventDefault(); jumpFind(); }}>
              <input aria-label="Find" value={findText} autoFocus placeholder={findOpen === "files" ? "Find in files" : "Find"} onChange={(event) => setFindText(event.target.value)} />
              {findOpen === "replace" ? <input aria-label="Replace" value={replaceText} placeholder="Replace" onChange={(event) => setReplaceText(event.target.value)} /> : null}
              <button type="submit">Find</button>
              {findOpen === "replace" ? <button type="button" onClick={replaceOne}>Replace</button> : null}
              {findOpen === "replace" ? <button type="button" onClick={replaceInFile}>All</button> : null}
              <button type="button" onClick={() => setFindOpen("")}>Close</button>
            </form>
          ) : null}
          {findOpen === "files" && findText.trim() ? (
            collectFileHits(files, findText).length ? (
              <div className="find-hits">
                {collectFileHits(files, findText).map((hit) => (
                  <button type="button" key={`${hit.path}:${hit.line}:${hit.text}`} onClick={() => revealFileHit(hit, findText)}>{hit.path}:{hit.line}<small>{hit.text}</small></button>
                ))}
              </div>
            ) : <p className="find-empty">No matches for {findText.trim()}</p>
          ) : null}
          {renameAsk ? (
            <form className="suggest-list" onSubmit={(event) => { event.preventDefault(); void commitRename(); }}>
              <label>Rename {renameAsk.word}<input aria-label="New name" value={renameAsk.next} onChange={(event) => setRenameAsk({ ...renameAsk, next: event.target.value })} /></label>
              <button type="submit">Rename</button>
              <button type="button" onClick={() => setRenameAsk(null)}>Cancel</button>
            </form>
          ) : null}
          {breakAsk ? (
            <form className="suggest-list" onSubmit={(event) => { event.preventDefault(); commitBreakCondition(); }}>
              <label>{lang === "zh" || lang === "zh-Hant" ? `第 ${breakAsk.line} 行的断点条件` : `Condition for line ${breakAsk.line}`}<input aria-label={lang === "zh" || lang === "zh-Hant" ? "断点条件" : "Breakpoint condition"} value={breakAsk.value} autoFocus placeholder={lang === "zh" || lang === "zh-Hant" ? "留空则每次都停止" : "Leave empty to always stop"} onChange={(event) => setBreakAsk({ ...breakAsk, value: event.target.value })} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setBreakAsk(null); } }} /></label>
              <button type="submit">{lang === "zh" || lang === "zh-Hant" ? "确定" : "Apply"}</button>
              <button type="button" onClick={() => setBreakAsk(null)}>{lang === "zh" || lang === "zh-Hant" ? "取消" : "Cancel"}</button>
            </form>
          ) : null}
          {refs.length ? (
            <div className="suggest-list">
              {refs.map((item) => (
                <button type="button" key={`${item.path}:${item.line}:${item.text}`} onClick={() => { openFile(item.path); setEditing(true); setCursorPos({ ln: item.line, col: 1 }); placeCaret(item.line, 1); setRefs([]); }}>{item.path}:{item.line}<small>{item.text}</small></button>
              ))}
            </div>
          ) : null}
          <div className={`editor-body${active ? "" : " is-welcome"}`} ref={codeRef} data-diff-mode="file" data-file-kind={mediaKind(active, content)} data-chars={String(shown || "").length} onDoubleClick={() => { if (!editing && !busy && active && diffMode === "file" && !historyView && !String(content).startsWith("data:") && !["pdf", "video", "audio", "binary"].includes(mediaKind(active, content))) setEditing(true); }}>
            {completeBox && (suggest.length || completeSign) ? (
              <div className="complete-pop" role="listbox" aria-label="Completions" data-source={completeFrom || "project"} style={{ left: completeBox.left, top: completeBox.top }} onMouseDown={(event) => event.preventDefault()}>
                <p className="complete-source">{completeFrom && completeFrom !== "project" ? engineLabel(completeFrom, lang === "zh" || lang === "zh-Hant") : (lang === "zh" || lang === "zh-Hant" ? "项目符号" : "Project symbols")}</p>
                {completeSign ? <p className="complete-sign">{completeSign}</p> : null}
                {suggest.map((item, index) => (
                  <button type="button" role="option" aria-selected={index === completeIndex} className={index === completeIndex ? "is-on" : ""} key={`${item.kind}-${item.name}`} onMouseEnter={() => setCompleteIndex(index)} onClick={() => acceptCompletion(item)}>
                    <strong>{item.name}</strong>
                    <em>{(lang === "zh" || lang === "zh-Hant" ? { keyword: "关键字", builtin: "内置", function: "函数", class: "类", method: "方法", parameter: "参数", import: "导入", module: "模块", variable: "变量" } : {})[item.kind] || item.kind}</em>
                    <small>{item.detail}</small>
                  </button>
                ))}
              </div>
            ) : null}
            {!active && !pluginSurface && !pluginDocument ? (
              <div className="editor-welcome">
                <div className="editor-welcome-head">
                  <div>
                    <span className="editor-welcome-mark" aria-hidden="true" />
                    <p className="kicker">WealthGuide</p>
                    <h2>Skill Workspace</h2>
                    <p className="lede">{lang === "zh" || lang === "zh-Hant" ? "打开文件、新建项目，或在右侧描述一个 Skill。" : "Open a file, start a project, or describe a skill."}</p>
                  </div>
                  <div className="editor-welcome-actions">
                    <button type="button" onClick={() => setDialog("project")}>{lang === "zh" || lang === "zh-Hant" ? "新建项目" : "New Project"}</button>
                    <button type="button" onClick={() => setDialog("disk")}>{lang === "zh" || lang === "zh-Hant" ? "打开项目" : "Open Project"}</button>
                  </div>
                </div>
                {(() => {
                  const paths = orderedPaths(Object.keys(files));
                  const root = paths[0]?.split("/")[0] || "";
                  const preferred = [`${root}/scripts/main.py`, `${root}/SKILL.md`].filter((path) => paths.includes(path));
                  const listed = (preferred.length ? preferred : paths.filter((path) => !path.endsWith(".svg"))).slice(0, 3);
                  if (!listed.length) return null;
                  return (
                    <div className="editor-welcome-files">
                      <p>{lang === "zh" || lang === "zh-Hant" ? "当前项目" : "This project"}</p>
                      <ul>{listed.map((path) => {
                        const name = path.split("/").pop();
                        const dir = path.slice(0, Math.max(0, path.length - name.length - 1));
                        return <li key={path}><button type="button" onClick={() => openFile(path)}><strong>{name}</strong>{dir ? <em>{dir}</em> : null}</button></li>;
                      })}</ul>
                    </div>
                  );
                })()}
                <div className="editor-welcome-billing" role="group" aria-label={lang === "zh" || lang === "zh-Hant" ? "计费周期" : "Billing period"}>
                  <button type="button" aria-pressed={studioBill === "monthly"} onClick={() => setStudioBill("monthly")}>{lang === "zh" || lang === "zh-Hant" ? "月付" : "Monthly"}</button>
                  <button type="button" aria-pressed={studioBill === "yearly"} onClick={() => setStudioBill("yearly")}>{lang === "zh" || lang === "zh-Hant" ? "年付 · 10 个月" : "Yearly · 10 months"}</button>
                </div>
                <section className="editor-welcome-plans" aria-label={lang === "zh" || lang === "zh-Hant" ? "方案" : "Plans"}>
                  {(studioCatalog?.plans?.length ? studioCatalog.plans : STUDIO_PLANS.map((plan) => ({ ...plan, features: lang === "zh" || lang === "zh-Hant" ? plan.zh : plan.en }))).map((plan) => {
                    const amount = studioBill === "yearly" ? plan.yearly : plan.monthly;
                    const current = studioLimits().plan === plan.id;
                    const label = current
                      ? (lang === "zh" || lang === "zh-Hant" ? "当前方案" : "Current plan")
                      : plan.id === "free"
                        ? (lang === "zh" || lang === "zh-Hant" ? "免费方案" : "Free plan")
                        : studioPay === plan.id
                          ? (lang === "zh" || lang === "zh-Hant" ? "正在打开" : "Opening")
                          : (lang === "zh" || lang === "zh-Hant" ? "订阅" : "Subscribe");
                    return (
                      <article key={plan.id} className={`plan-card${plan.recommended ? " is-recommended" : ""}${current ? " is-current" : ""}`}>
                        <header>
                          <strong>{{ free: "Free", basic: "Basic", pro: "Pro", max: "Max" }[plan.id] || plan.name || plan.id}</strong>
                          {plan.recommended ? <span className="plan-badge">{lang === "zh" || lang === "zh-Hant" ? "推荐" : "Recommended"}</span> : null}
                        </header>
                        <p className="plan-price">${Number(amount || 0)}</p>
                        <p className="plan-cycle">{studioBill === "yearly" ? (lang === "zh" || lang === "zh-Hant" ? "每年，按 10 个月计" : "Per year, priced as 10 months") : (lang === "zh" || lang === "zh-Hant" ? "每月" : "Per month")}</p>
                        <ul>{(plan.features || []).map((item) => <li key={item}>{item}</li>)}</ul>
                        <button type="button" className="plan-choose" disabled={current || plan.id === "free" || studioPay === plan.id} onClick={() => chooseStudioPlan(plan)}>{label}</button>
                      </article>
                    );
                  })}
                </section>
              </div>
            ) : compare ? (
              <div className="compare-grid" data-compare="true">
                <section>
                  <h3>{compare.left.model}</h3>
                  <p>{compare.left.description}</p>
                </section>
                <section>
                  <h3>{compare.right.model}</h3>
                  <p>{compare.right.description}</p>
                </section>
              </div>
            ) : editing && !busy && active && !historyView ? (
              <div className={`editor-edit${splitPath && files[splitPath] != null ? " is-split" : ""}`}>
                {caretMarks.length ? (
                  <div className="editor-carets" aria-hidden="true">
                    {caretMarks.map((mark) => (
                      <span key={mark.key}>
                        {mark.sel ? <i className="editor-caret-range" style={{ top: mark.sel.top, left: mark.sel.left, width: mark.sel.width, height: mark.sel.height }} /> : null}
                        <i className="editor-caret-bar" style={{ top: mark.top, left: mark.left, height: mark.height }} />
                      </span>
                    ))}
                  </div>
                ) : null}
              <div className="editor-pane">
              <EditHighlight path={active} content={content} />
              <textarea className="editor-input" value={content} title={extraCarets.length ? (lang === "zh" || lang === "zh-Hant" ? `${extraCarets.length + 1} 个光标` : `${extraCarets.length + 1} cursors`) : undefined} aria-autocomplete="list" aria-expanded={Boolean(completeBox)} onChange={(event) => { onEdit(event.target.value); syncCaret(event.target); refreshCompletion(event.target); syncEditLayer(event.target); }} onScroll={(event) => { syncEditLayer(event.currentTarget); if (extraCarets.length) setCaretMarks(measureCarets(event.currentTarget, extraCarets)); }} onMouseDown={(event) => { if (!event.altKey) return; const field = event.currentTarget; setExtraCarets((list) => [...list, { start: field.selectionStart || 0, end: field.selectionEnd || 0 }]); }} onClick={(event) => { syncCaret(event.currentTarget); if (!event.altKey) { setExtraCarets([]); clearCompletion(); } }} onKeyDown={(event) => {
                const field = event.currentTarget;
                if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.code === "KeyD") {
                  event.preventDefault();
                  addNextCaret(field);
                  return;
                }
                if (event.key === "Escape" && extraCarets.length) {
                  event.preventDefault();
                  setExtraCarets([]);
                  return;
                }
                if (extraCarets.length && !event.metaKey && !event.ctrlKey && !event.altKey) {
                  if (event.key === "Backspace") { event.preventDefault(); editEveryCaret(field, "", 1, 0); return; }
                  if (event.key === "Delete") { event.preventDefault(); editEveryCaret(field, "", 0, 1); return; }
                  if (event.key === "Enter") { event.preventDefault(); editEveryCaret(field, "\n"); return; }
                  if (event.key.length === 1) { event.preventDefault(); editEveryCaret(field, event.key); return; }
                }
                if (completeBox && (suggest.length || completeSign)) {
                  if (event.key === "ArrowDown" && suggest.length) {
                    event.preventDefault();
                    setCompleteIndex((index) => (index + 1) % suggest.length);
                    return;
                  }
                  if (event.key === "ArrowUp" && suggest.length) {
                    event.preventDefault();
                    setCompleteIndex((index) => (index - 1 + suggest.length) % suggest.length);
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    clearCompletion();
                    return;
                  }
                  if ((event.key === "Enter" || event.key === "Tab") && suggest.length) {
                    event.preventDefault();
                    acceptCompletion(suggest[Math.min(completeIndex, suggest.length - 1)]);
                    return;
                  }
                }
                if ((event.ctrlKey || event.metaKey) && event.key === " ") {
                  event.preventDefault();
                  syncCaret(event.currentTarget);
                  refreshCompletion(event.currentTarget, { force: true });
                }
              }} onKeyUp={(event) => syncCaret(event.currentTarget)} onSelect={(event) => syncCaret(event.currentTarget)} spellCheck="false" aria-label={`Edit ${active}`} />
              </div>
              {splitPath && files[splitPath] != null ? (
                <div className="editor-pane">
                  <EditHighlight path={splitPath} content={files[splitPath]} />
                  <textarea className="editor-input is-split-pane" value={files[splitPath]} aria-label={`Edit ${splitPath}`} spellCheck="false" onChange={(event) => onEditPath(splitPath, event.target.value)} onScroll={(event) => syncEditLayer(event.currentTarget)} />
                </div>
              ) : null}
              </div>
            ) : debugAt && debugAt.path === active && /\.html?$/i.test(debugAt.path || "") ? (
              <div className="plugin-stage">
                <div className="plugin-editor">
                  <strong>HTML</strong>
                  <em>{lang === "zh" || lang === "zh-Hant" ? "调试中的页面" : "Page being debugged"}</em>
                </div>
                <div className="plugin-frame-host" ref={htmlHostRef} />
              </div>
            ) : pluginDocument || pluginSurface || (pageView && window.parent !== window) ? (
              <div className="plugin-stage">
                <div className="plugin-editor">
                  <strong>{pluginDocument?.title || pluginSurface?.name || pageView?.name || "Plugin"}</strong>
                  <em>{pluginDocument ? (lang === "zh" || lang === "zh-Hant" ? "插件打开的文档" : "Document opened by the plugin") : (pluginSurface?.extensionName || pageView?.extensionName || "")}</em>
                  {fileEditor?.commands?.map((command) => <button type="button" key={command.id} onClick={() => runPluginCommand(command.id)}>{command.title}</button>)}
                  <button type="button" onClick={() => { setPluginDocument(null); setPluginSurface(null); if (pageView) releaseEmbed(pageView); }}>{lang === "zh" || lang === "zh-Hant" ? "关闭" : "Close"}</button>
                </div>
                {pluginDocument ? (
                  <CodeView path={pluginDocument.title || "plugin.txt"} content={pluginDocument.text} onCursor={setCursorPos} cursorLine={1} breaks={[]} marks={[]} problems={[]} />
                ) : (
                  <div className="plugin-frame-host">
                    {pluginSurface?.nodes?.length ? (
                      <ul className="plugin-tree">
                        {pluginSurface.nodes.map((node, index) => (
                          <li key={`${node.label}:${index}`}>
                            {node.command || node.path ? (
                              <button type="button" style={{ paddingLeft: 12 + node.depth * 14 }} onClick={() => openSurfaceNode(node)}>{node.label}</button>
                            ) : <span style={{ paddingLeft: 12 + node.depth * 14 }}>{node.label}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {pluginSurface?.page ? (
                      <iframe ref={pluginFrameRef} className="plugin-frame" sandbox="allow-scripts" src={pluginSurface.page} title={pluginSurface.name || "Plugin"} />
                    ) : pluginSurface?.kind === "webview" && pluginSurface.html ? (
                      <iframe className="plugin-frame" sandbox="" srcDoc={pluginSurface.html} title={pluginSurface.name || "Plugin"} />
                    ) : null}
                    {!pluginSurface?.nodes?.length && !pluginSurface?.page && !(pluginSurface?.kind === "webview" && pluginSurface.html) ? (
                      <p>{lang === "zh" || lang === "zh-Hant" ? "这个插件界面还没有可显示的内容。" : "This plugin view does not have anything to show yet."}</p>
                    ) : null}
                  </div>
                )}
              </div>
            ) : fileView !== "source" && ["image", "html", "csv", "pdf", "video", "audio"].includes(mediaKind(active, content)) ? (
              <FileStage kind={mediaKind(active, content)} path={active} content={content} />
            ) : fileView === "preview" && mediaKind(active, content) === "markdown" && extensionHostRef.current.activate("markdown") ? (
              <FileStage kind="markdown" path={active} content={content} />
            ) : (
              <>
                {fileEditor ? (
                  <div className="plugin-editor">
                    <strong>{fileEditor.name}</strong>
                    <em>{lang === "zh" || lang === "zh-Hant" ? "此文件的编辑器" : "Editor for this file"}</em>
                    {fileEditor.commands.map((command) => <button type="button" key={command.id} onClick={() => runPluginCommand(command.id)}>{command.title}</button>)}
                    {fileEditor.view ? <button type="button" onClick={() => requestEmbed(fileEditor.view)}>{lang === "zh" || lang === "zh-Hant" ? "打开界面" : "Open interface"}</button> : null}
                  </div>
                ) : null}
                {hoverTip ? <div className="hover-tip" role="tooltip"><strong>{hoverTip.title}</strong><em>{hoverTip.detail}</em></div> : null}
                <CodeView path={active || "txt"} rows={inlineRows[active]} content={shown || (busy ? "" : "Select a file in the explorer, or describe a skill in the agent panel.")} onCursor={setCursorPos} cursorLine={cursorPos.ln} breaks={breaks[active] || []} conditions={breakWhen[active] || {}} marks={bookmarks.filter((item) => item.path === active).map((item) => item.line)} problems={shownProblems.filter((item) => item.path === active)} onBreak={(line, event) => toggleBreak(active, line, event)} onHover={(line, column) => { if (!line) { setHoverTip(null); return; } const info = hoverInfo(files, active, line, column, localLangs); const live = lspHover && lspHover.line === line ? { title: String(lspHover.text).slice(0, 90), detail: String(lspHover.text).slice(0, 240) } : info; setHoverTip(live && live.title ? live : null); }} />
              </>
            )}
          </div>
          {pageView && window.parent !== window && !active ? (
            <div className="plugin-dock">
              <strong>{pageView.name}</strong>
              <em>{pageView.extensionName}{pageView.container ? ` · ${pageView.container}` : ""}</em>
              <button type="button" onClick={() => releaseEmbed(pageView)}>{lang === "zh" || lang === "zh-Hant" ? "关闭" : "Close"}</button>
            </div>
          ) : null}
          <footer className="editor-status">
            <span>Ln {cursorPos.ln}, Col {cursorPos.col}</span>
            {[
              ["indent", indentLabel, [["Spaces: 2", "Spaces: 2"], ["Spaces: 4", "Spaces: 4"], ["Tabs", "Tabs"]], applyIndent],
              ["encoding", encoding, [["UTF-8", "UTF-8"], ["UTF-16", "UTF-16"], ["Latin-1", "Latin-1"]], applyEncoding],
              ["eol", eol, [["LF", "LF"], ["CRLF", "CRLF"]], applyEol],
            ].map(([id, label, options, choose]) => (
              <span key={id} className="status-item">
                <button
                  type="button"
                  aria-expanded={statusMenu === id}
                  aria-label={label}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (statusMenu === id) {
                      setStatusMenu("");
                      return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    setStatusMenuBox({ left: Math.max(8, Math.round(rect.right - 148)), bottom: Math.round(window.innerHeight - rect.top + 6) });
                    setStatusMenu(id);
                  }}
                >{label}</button>
                {statusMenu === id ? (
                  <span className="editor-status-pop" role="menu" style={statusMenuBox ? { position: "fixed", left: statusMenuBox.left, bottom: statusMenuBox.bottom, zIndex: 80 } : undefined} onClick={(event) => event.stopPropagation()}>
                    {options.map(([value, text]) => (
                      <button type="button" role="menuitemradio" aria-checked={label === value} className={label === value ? "is-on" : ""} key={value} onClick={() => { choose(value); setStatusMenu(""); }}>{text}</button>
                    ))}
                  </span>
                ) : null}
              </span>
            ))}
            {["image", "html", "markdown", "csv", "pdf", "video", "audio"].includes(mediaKind(active, content)) && !String(content).startsWith("data:") ? (
              <button type="button" aria-label={fileView === "preview" || (fileView !== "source" && mediaKind(active, content) !== "markdown") ? "Show source" : "Show preview"} onClick={() => { setFileView(fileView === "preview" || (fileView !== "source" && mediaKind(active, content) !== "markdown") ? "source" : "preview"); setEditing(false); }}>
                {fileView === "preview" || (fileView !== "source" && mediaKind(active, content) !== "markdown") ? "Source" : "Preview"}
              </button>
            ) : null}
            <span>{fileView === "preview" && mediaKind(active, content) === "markdown" && extensionHostRef.current.activate("markdown") ? "Markdown Preview" : `${shownLanguage(active)}${lspEngine ? ` · ${engineLabel(lspEngine, lang === "zh" || lang === "zh-Hant")}` : ""}`}</span>
          </footer>
        </section>
        <div className="splitter" hidden={focusMode} role="separator" aria-orientation="vertical" aria-label="Resize agent" onPointerDown={(event) => dragPane("agent", event)} />
        <section className={`agent${narrow && drawer === "agent" ? " is-drawer" : ""}`} aria-label="Agent" hidden={focusMode || (narrow && drawer !== "agent")} data-right-tab={rightTab} style={{ width: agentW }}>
          <div className="skill-details-title"><span>{t.skillDetails}</span></div>
          <div className="side-tabs" role="tablist" aria-label="Right panel">
            {[
              ["process", "PROCESS", "flow"],
              ["preview", "PREVIEW", "eye"],
              ["chart", "CHART", "chart"],
            ].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={rightTab === id && !iconPanel} className={rightTab === id && !iconPanel ? "is-active" : ""} onClick={() => { if (id === "process") showProcess(); else { setRightTab(id); setIconPanel(""); } }}>
                {id === "process" ? (
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M8 2v12M5 5h6M5 8h6M5 11h6" /></svg>
                ) : id === "preview" ? (
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4S1.5 8 1.5 8z" /><circle cx="8" cy="8" r="1.6" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 12.5h2.2V7H2zm4.4 0h2.2V3.5H6.4zm4.4 0H13V6H10.8z" /></svg>
                )}
                {id === "process" ? t.process : id === "preview" ? t.preview : t.chart}
              </button>
            ))}
          </div>
          <div className="agent-scroll">
          {!iconPanel && rightTab === "preview" && livePreview ? <LiveResult preview={livePreview} content={content} copy={t} /> : null}
          {!iconPanel && rightTab === "process" ? (
            <AgentTrace
              prompt={tracePrompt}
              events={traceEvents}
              review={review}
              copy={t}
              openReview={traceOpen}
              busy={busy || review?.status === "streaming"}
              fileCount={review?.files?.length || Object.keys(files).length}
              terminals={terminals.length}
              onStop={stopStream}
              onReview={() => {
                setTraceOpen(true);
                const file = review?.files?.[0];
                if (file) focusReviewFile(file);
                else setStatus("Nothing to review yet");
              }}
              onTerminal={() => { setBottomFold(false); setBottomTab("terminal"); }}
              onOpen={(path) => { if (path) openFile(path); }}
              onAccept={acceptReview}
              onReject={rejectReview}
              onFocus={focusReviewFile}
              commandGate={commandGate}
              commandPolicy={commandPolicy}
              onPolicy={chooseCommandPolicy}
              onSkip={() => settleCommand("skip")}
              onRun={() => settleCommand("run")}
            />
          ) : null}
          {confirm ? (
            <div className="confirm-bar" role="group" aria-label="Confirm">
              <span>{confirm.step < 2 ? `Confirm ${confirm.label}?` : `Confirm again: ${confirm.label}`}</span>
              <button type="button" onClick={onConfirmYes}>Confirm</button>
              <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          ) : null}
          {!iconPanel && rightTab === "chart" && !charts ? (
            <StudioChart files={files} onOpen={(path) => openFile(path)} />
          ) : null}
          {!iconPanel && rightTab === "chart" && charts ? (
          <Charts
            charts={charts}
            chart={chart}
            zoom={chartZoom}
            full={chartFull}
            collapsed={collapsedNodes}
            onToggle={(id) => setCollapsedNodes((current) => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })}
            onChart={setChart}
            onZoom={() => setChartZoom((value) => (value >= 1.7 ? 1 : Number((value + 0.35).toFixed(2))))}
            onFit={() => setChartZoom(1)}
            onFull={() => setChartFull((value) => !value)}
            onExport={() => {
              const svg = document.querySelector(".chart-stage svg");
              if (!svg) return;
              const url = URL.createObjectURL(new Blob([svg.outerHTML], { type: "image/svg+xml" }));
              const link = document.createElement("a");
              link.href = url;
              link.download = `${chart}.svg`;
              link.click();
              URL.revokeObjectURL(url);
            }}
            onPick={(node) => {
              setLogMark(node.path);
              openFile(node.path);
            }}
            onReparent={(from, to) => {
              const result = reparentSkill(filesRef.current, charts, from, to);
              if (!result) return;
              pushUndo("reparent");
              updateFiles(result.files);
              setCharts(result.charts);
              setSampleChrome(false);
              setActive(result.focus);
              setTabs((open) => (open.includes(result.focus) ? open : [...open, result.focus]));
              setStatus(`Reparented ${result.child} under ${result.parent}`);
            }}
          />
          ) : null}
          {iconPanel === "history" ? (
              <div className="quiet-body transcript" ref={chatRef}>
                <ul className="version-list" aria-label="Versions">
                  {versions.length ? (
                    versions.map((version) => (
                      <li key={version.id}>
                        <button type="button" onClick={() => openVersion(version)}>{version.label}</button>
                        <button type="button" onClick={() => restoreVersion(version)}>Restore</button>
                      </li>
                    ))
                  ) : (
                    <li className="muted">Each write is saved here.</li>
                  )}
                </ul>
                {messages.map((message) => (
                  <article key={message.id} className={`msg msg-${message.role}`}>
                    {message.role === "assistant" && (
                      <span className={`chip chip-${message.style || message.model || "auto"}`}>
                        {allModels.find((item) => item.id === message.model)?.label || modelName} · {modeLabel(message.mode || "agent")}
                      </span>
                    )}
                    {message.role === "user" && <span className="who">You</span>}
                    {message.role === "system" && <span className="who">System</span>}
                    <p>{message.text}</p>
                  </article>
                ))}
              </div>
            ) : null}
          {iconPanel === "templates" ? (
            <div className="quiet-body">
              {TEMPLATES.map((item) => (
                <button key={item.id} type="button" disabled={busy} onClick={() => onSubmit({ preventDefault() {} }, undefined, item.text)}>
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
          {iconPanel === "import" ? (
            <div className="import-box">
              <textarea aria-label="Paste SKILL.md" value={importText} placeholder="Paste a SKILL.md" onChange={(event) => setImportText(event.target.value)} />
              <button type="button" onClick={commitImport} disabled={busy || !importText.trim()}>
                Open pasted skill
              </button>
            </div>
          ) : null}
          {!iconPanel && rightTab === "preview" && sampleChrome ? (
            <SkillPreview files={files} active={active} copy={t} onOpen={(path) => openFile(path)} onTest={runPreviewTest} />
          ) : null}
          {!iconPanel && rightTab === "preview" && !sampleChrome ? (
          <section className="quiet-body run-dock" data-run-status={run ? (run.ok ? "pass" : "fail") : "idle"} aria-label="Run result">
            {run ? (
              <>
                <p className={run.ok ? "pass" : "fail"}>
                  {run.streaming ? "Running" : run.ok ? "Pass" : "Fail"}
                  {run.skillName ? ` · ${run.skillName}` : ""}
                  <span className="muted"> · Target database: {dialectLabel(dialect)}{dialect === "sqlite" ? ", in the browser" : ""}</span>
                </p>
                {run.steps.map((step) => (
                  <article key={`${step.label}-${step.command}`} className="run-step" data-ok={step.ok && !step.pending ? "true" : step.pending ? "pending" : "false"}>
                    <strong>
                      {step.pending ? "Running" : step.ok ? "Pass" : "Fail"} {step.label}
                    </strong>
                    {step.command ? <code>{step.command}</code> : null}
                    <pre className="run-output">{step.output}</pre>
                    {(step.tables || []).map((table) => (
                      <ResultTable key={table.caption} table={table} />
                    ))}
                  </article>
                ))}
              </>
            ) : (
              <p className="muted">Run the open skill from the editor.</p>
            )}
          </section>
          ) : null}
          {iconPanel === "connections" ? (
          <div className="quiet-body connections">
            <section className="preview-block" data-dialect={dialect}>
              <h3>Database</h3>
              <label className="model-label">
                Type
                <select aria-label="Database type" value={dialect} onChange={(event) => onDialect(event.target.value)}>
                  {DIALECTS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {dialect === "sqlite" ? (
                <input
                  aria-label="SQLite file path"
                  value={dbFile}
                  placeholder="File path. Leave empty to run in browser memory."
                  onChange={(event) => setDbFile(event.target.value)}
                />
              ) : (
                <div className="db-fields">
                  <input aria-label="Host" value={dbHost} placeholder="Host" onChange={(event) => setDbHost(event.target.value)} />
                  <input
                    aria-label="Port"
                    value={dbPort}
                    placeholder={DIALECTS.find((item) => item.id === dialect)?.port || "Port"}
                    onChange={(event) => setDbPort(event.target.value)}
                  />
                  <input aria-label="Database name" value={dbName} placeholder="Database name" onChange={(event) => setDbName(event.target.value)} />
                  <input aria-label="User" value={dbUser} placeholder="User" onChange={(event) => setDbUser(event.target.value)} />
                  <input
                    aria-label="Password"
                    type="password"
                    autoComplete="off"
                    spellCheck="false"
                    value={dbPassword}
                    placeholder="Password, this page only"
                    onChange={(event) => setDbPassword(event.target.value)}
                  />
                  <input
                    aria-label="Connection URL"
                    type="password"
                    autoComplete="off"
                    spellCheck="false"
                    value={dbUrl}
                    placeholder="Connection URL, this page only"
                    onChange={(event) => setDbUrl(event.target.value)}
                  />
                </div>
              )}
              <button type="button" onClick={testDb}>
                Test connection
              </button>
              {dbMessage ? <p className={dbOk ? "pass" : "fail"}>{dbMessage}</p> : null}
              <p className="muted">The password and connection URL are not written to SKILL.md, package.json, scripts, or the transcript.</p>
            </section>
            <section className="preview-block" data-vector={vectorStore || "none"}>
              <h3>Vector</h3>
              <label className="model-label">
                Store
                <select aria-label="Vector store" value={vectorStore} onChange={(event) => onVector(event.target.value)}>
                  <option value="">None</option>
                  {VECTOR_STORES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {vectorStore ? (
                <div className="db-fields">
                  {VECTOR_STORES.find((item) => item.id === vectorStore).fields.map((field) => (
                    <input
                      key={field.id}
                      aria-label={`${vectorLabel(vectorStore)} ${field.label}`}
                      type={field.secret ? "password" : "text"}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={field.placeholder}
                      value={vectorFields[field.id] || ""}
                      onChange={(event) => setVectorFields((current) => ({ ...current, [field.id]: event.target.value }))}
                    />
                  ))}
                </div>
              ) : null}
              <button type="button" onClick={testVector}>
                Test
              </button>
              {vectorMessage ? <p className={vectorOk ? "pass" : "fail"}>{vectorMessage}</p> : null}
              <p className="muted">The API key and token stay on this page and are not written to SKILL.md, package.json, scripts, or the transcript.</p>
            </section>
            <section className="preview-block github-box">
              <h3>Repository</h3>
              <form
                className="github-form"
                onSubmit={(event) => {
                  setGitBranch("");
                  connectGithub(event);
                }}
              >
                <input
                  aria-label="GitHub repository"
                  value={repoInput}
                  placeholder="owner/name"
                  onChange={(event) => setRepoInput(event.target.value)}
                />
                <input
                  aria-label="GitHub token, this page only"
                  type="password"
                  autoComplete="off"
                  spellCheck="false"
                  value={token}
                  placeholder="Token optional, this page only"
                  onChange={(event) => setToken(event.target.value)}
                />
                <button type="submit" disabled={gitBusy || !repoInput.trim()}>
                  {gitBusy ? "Connecting…" : "Connect"}
                </button>
              </form>
              <p className="muted">The token is not written to SKILL.md or package.json.</p>
              {preview.githubError ? <p className="fail">{preview.githubError}</p> : null}
              {github && !github.error ? (
                <>
                  <label className="model-label">
                    Branch
                    <select
                      aria-label="Branch"
                      value={gitBranch}
                      onChange={(event) => {
                        setGitBranch(event.target.value);
                        connectGithub(null, event.target.value);
                      }}
                    >
                      {github.branches.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {github.owner}/{github.name} · {repoFiles.length} files
                    {github.truncated ? " (tree truncated)" : ""}
                  </p>
                  <ul className="repo-tree">
                    {visibleRepoFiles.map((path) => (
                      <li key={path}>{path}</li>
                    ))}
                  </ul>
                  {repoFiles.length > visibleRepoFiles.length ? <p className="muted">{repoFiles.length - visibleRepoFiles.length} more files</p> : null}
                  <h3>Skills in the repository</h3>
                  {github.skills.length ? (
                    <ul className="skill-picks">
                      {github.skills.map((skill) => (
                        <li key={skill.skillPath}>
                          <span>{skill.skillPath}</span>
                          <button type="button" onClick={() => openRemoteSkill(skill)} disabled={gitBusy || busy}>
                            Open
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">No skill under .cursor/skills or cursor/skills.</p>
                  )}
                </>
              ) : null}
              {github?.error ? <p className="fail">{github.error}</p> : null}
            </section>
          </div>
          ) : null}
          {!iconPanel && rightTab === "preview" && !sampleChrome ? (
          <div className="quiet-body extras">
            <section className="preview-block" data-env={envName}>
              <label className="model-label">
                Environment
                <select aria-label="Environment" value={envName} onChange={(event) => setEnvName(event.target.value)}>
                  <option value="dev">dev</option>
                  <option value="staging">staging</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              <p data-env-host={environment.host}>Host: {environment.host}</p>
              <p data-env-flags={environment.flags}>Flags: {environment.flags}</p>
              <button type="button" onClick={confirmEnvironment}>Confirm environment</button>
              <p className="muted">Switching the environment changes this preview only. SKILL.md stays as it is until you confirm.</p>
            </section>
            <section className="preview-block">
              <h3>{meta?.name || projectName}</h3>
              <p>{meta?.goal || "No description yet."}</p>
              <p data-test-result={run ? (run.ok ? "pass" : "fail") : "none"}>Test result: {run ? (run.ok ? "Pass" : "Fail") : "Not run yet"}</p>
              <button type="button" onClick={() => setIconPanel("history")}>History</button>
            </section>
            <p className="type-badge">{preview.typeLabel}</p>
            {preview.levels?.length ? (
              <>
                <PreviewList title="Level jobs" items={preview.levels.map((level) => `${level.title}: ${level.job}`)} />
                <PreviewList title="Call order" items={preview.callOrder} ordered />
                <section className="preview-block">
                  <h3>Expected output sample</h3>
                  <pre className="run-output">{preview.expectedSample}</pre>
                </section>
              </>
            ) : null}
            {preview.planPending && (
              <section className="preview-block" data-plan-pending="true">
                <h3>Plan (not written yet)</h3>
                {preview.planFiles?.length ? (
                  <ul>
                    {preview.planFiles.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No file changes.</p>
                )}
                <button type="button" onClick={confirmPlan} disabled={busy || !pendingPlan}>
                  Confirm write
                </button>
              </section>
            )}
            {preview.askNote ? (
              <section className="preview-block">
                <h3>Answer</h3>
                <p>{preview.askNote}</p>
              </section>
            ) : null}
            <PreviewList title="Success path" items={preview.flow} ordered />
            {preview.risk ? <p data-risk="true">{preview.risk}</p> : null}
            {preview.missing ? <p data-missing="true">{preview.missing}</p> : null}
            <PreviewList title="Expected output" items={preview.expected} />
            <section className="preview-block" data-failure="true">
              <h3>Failure path</h3>
              <p>Failing step: {failure.step}</p>
              <p>Rollback: {failure.rollback}</p>
              <pre className="run-output">{failure.error}</pre>
            </section>
            <PreviewList title="Files" items={preview.fileList} />
            <PreviewList title="Test hints" items={preview.tests} />
            {preview.databaseOp && (
              <section className="preview-block" data-database-operation={preview.databaseOp}>
                <h3>Database operation</h3>
                <p>{preview.databaseOp}</p>
              </section>
            )}
            <section className="preview-block">
              <h3>Install</h3>
              {preview.python.packages.length > 0 ? (
                <>
                  <p>Python dependencies: {preview.python.packages.join(", ")}</p>
                  <code>{preview.python.command}</code>
                </>
              ) : null}
              <p>{preview.python.note}</p>
            </section>
          </div>
          ) : null}
          </div>
          <form className="composer" onSubmit={(event) => onSubmit(event)}>
            <div className="composer-main">
              <input
                ref={uploadRef}
                type="file"
                accept=".txt,.md,.sql,.json,.csv,.yaml,.yml,.toml,.xml,.py,.js,.ts,.sh,.env,text/plain"
                aria-label="Upload a text file"
                hidden
                onChange={onUploadFile}
              />
              <div className="prompt-box">
              {!sampleChrome && !started ? (
                <div className="examples" aria-label="Examples">
                  {EXAMPLES.map((example) => (
                    <button type="button" key={example.id} onClick={() => onSubmit(null, null, example.text)}>{example.label}</button>
                  ))}
                </div>
              ) : null}
              {!sampleChrome && !started && !Object.keys(files).some((path) => path.endsWith("SKILL.md")) ? (
                <ul className="start-list" aria-label="Templates">
                  {TEMPLATES.map((item) => (
                    <li key={item.id}><button type="button" onClick={() => onSubmit(null, null, item.text)}>{item.label}</button></li>
                  ))}
                </ul>
              ) : null}
              {suggestTemplate(draft) && suggestTemplate(draft).text !== draft ? (
                <button type="button" className="suggest" onClick={() => setDraft(suggestTemplate(draft).text)}>Use {suggestTemplate(draft).label} template</button>
              ) : null}
              <div className="desc-head">
                <label className="desc-label" htmlFor="request">{t.description}</label>
                <span className="desc-count">{draft.length}/500</span>
              </div>
              {contexts.length ? (
                <div className="context-row">
                  {contexts.map((item) => (
                    <span key={item.id} className="context-chip">{item.kind === "table" ? "Table" : item.kind === "db" ? "DB" : "File"} {item.name}<button type="button" aria-label={`Remove ${item.name}`} onClick={() => setContexts((current) => current.filter((entry) => entry.id !== item.id))}>×</button></span>
                  ))}
                </div>
              ) : null}
              <div className="request-frame">
              <textarea
                id="request"
                value={draft}
                maxLength={500}
                placeholder={t.describe}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const packed = event.dataTransfer.getData("application/x-skill-context");
                  if (packed) {
                    const item = JSON.parse(packed);
                    setContexts((current) => [...current, { id: uid(), kind: item.kind, name: item.name, text: item.text, db: item.db }]);
                    return;
                  }
                  if (event.dataTransfer.files?.length) {
                    readContextFiles([...event.dataTransfer.files], "file");
                    return;
                  }
                  const path = event.dataTransfer.getData("text/plain");
                  if (path && filesRef.current[path] != null) setContexts((current) => [...current, { id: uid(), kind: "file", name: path, text: String(filesRef.current[path]).slice(0, 4000) }]);
                }}
                onChange={(event) => setDraft(event.target.value.slice(0, 500))}
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") onSubmit(event);
                }}
              />
              </div>
              </div>
              {modelsOpen ? (
                <div className="models-panel">
                  <div className="models-form">
                    <input
                      aria-label="Model display name"
                      value={modelDraft}
                      placeholder="Display name"
                      onChange={(event) => setModelDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addModel(event);
                        }
                      }}
                    />
                    <select aria-label="Model provider" value={modelProvider} onChange={(event) => setModelProvider(event.target.value)}>
                      {PROVIDERS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <button type="button" disabled={!modelDraft.trim()} onClick={addModel}>
                      Add model
                    </button>
                  </div>
                  {customModels.length ? (
                    <ul>
                      {customModels.map((item) => (
                        <li key={item.id}>
                          {item.label} · {PROVIDERS.find((provider) => provider.id === item.provider)?.label}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">Added models stay in this page only.</p>
                  )}
                </div>
              ) : null}
            </div>
            {planDraft ? (
              <div className="plan-bar" role="group" aria-label="Confirm plan">
                <span>Plan is ready. Confirm to write the skill files.</span>
                <button type="button" className="go" onClick={confirmPlan}>Confirm</button>
                <button type="button" onClick={() => { setPlanDraft(""); setStatus("Ready"); }}>Cancel</button>
              </div>
            ) : null}
            <div className="composer-side">
              <div className="skill-pop-wrap">
                <button type="button" className="chip" aria-expanded={modeOpen} aria-label="Mode" onClick={(event) => { event.stopPropagation(); setModeOpen((open) => !open); setModelMenuOpen(false); setSkillOpen(false); }}>
                  <span>{modeLabel(mode)}</span>
                  <svg className="caret" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 6h8L8 11z" /></svg>
                </button>
                {modeOpen ? (
                  <div className="menu-pop mode-pop" role="listbox" aria-label="Mode" onClick={(event) => event.stopPropagation()}>
                    {STUDIO_MODES.map((item) => (
                      <button type="button" role="option" aria-selected={mode === item.id} className={mode === item.id ? "is-on" : ""} key={item.id} disabled={!(findModel(model).modes || []).includes(item.id)} onClick={() => { onMode(item.id); setModeOpen(false); }}>
                        <strong>{item.label}</strong>
                        <small>{item.blurb}</small>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="skill-pop-wrap">
                <button ref={modelButtonRef} type="button" className="chip model-chip" aria-expanded={modelMenuOpen} aria-label="Model" onClick={(event) => {
                  event.stopPropagation();
                  setModelMenuBox(placeModelMenu(event.currentTarget));
                  setModelMenuOpen((open) => !open);
                  setModelQuery("");
                  setModelEdit("");
                  setModeOpen(false);
                  setSkillOpen(false);
                }}>
                  <span>{modelName}</span>
                  <svg className="caret" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 6h8L8 11z" /></svg>
                </button>
                {modelMenuOpen ? (
                  <div className="menu-pop model-pop" role="listbox" aria-label="Model" style={modelMenuBox ? { position: "fixed", bottom: modelMenuBox.bottom, right: modelMenuBox.right, left: "auto", top: "auto", width: modelMenuBox.width, maxHeight: modelMenuBox.maxHeight, zIndex: 80 } : undefined} onClick={(event) => event.stopPropagation()}>
                    <label className="model-search">
                      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" d="M9.6 9.6 12.4 12.4" /></svg>
                      <input aria-label="Search models" placeholder="Search models" value={modelQuery} onChange={(event) => setModelQuery(event.target.value)} />
                    </label>
                    <button type="button" className="model-auto" role="switch" aria-checked={model === "auto"} onClick={() => onModel({ target: { value: model === "auto" ? (modelPinned || "grok-4.7") : "auto" } })}>
                      <span>Auto</span>
                      <b className={model === "auto" ? "toggle is-on" : "toggle"} aria-hidden="true"><em /></b>
                    </button>
                    <div className="model-scroll">
                    {[...STUDIO_CATALOG, ...studioModels, ...customModels].filter((item) => modelMenuTitle(item, modelOpts).toLowerCase().includes(modelQuery.trim().toLowerCase())).map((item) => {
                          const pick = modelChoice(item.id, modelOpts);
                          return (
                            <div className={`model-row${modelEdit === item.id ? " is-editing" : ""}`} key={item.id}>
                              <button type="button" role="option" aria-selected={model === item.id} className={model === item.id ? "is-on" : ""} onClick={() => { onModel({ target: { value: item.id } }); setModelMenuOpen(false); setModelEdit(""); }}>
                                <span className="model-name">{item.label}</span>
                                <span className="model-meta">
                                  {pick.effort ? <em className="model-effort">{pick.effort}</em> : null}
                                  {pick.fast ? <em className="model-fast">Fast</em> : null}
                                  {model === item.id ? <em className="model-mode">{modeLabel(modes[item.id] || mode)}</em> : null}
                                </span>
                              </button>
                              <button type="button" className="model-edit" aria-label={`Edit ${item.label}`} aria-expanded={modelEdit === item.id} onClick={() => {
                                if (modelEdit === item.id) {
                                  setModelEdit("");
                                  return;
                                }
                                setModelEdit(item.id);
                                setConnDraft({
                                  id: item.id,
                                  endpoint: modelConns[item.id]?.endpoint || item.endpoint || providerEndpoint(item.provider),
                                  key: modelKeys[item.id] || "",
                                });
                              }}>
                                <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M9.6 3.1 12.9 6.4 6.2 13.1H2.9V9.8zM8.4 4.3l3.3 3.3" /></svg>
                              </button>
                            </div>
                          );
                        })}
                    </div>
                    <button type="button" className="add-model" onClick={() => { setModelMenuOpen(false); setModelEdit(""); setAddModelOpen(true); }}>More Models</button>
                  </div>
                ) : null}
                {modelMenuOpen && modelEdit ? (() => {
                  const caps = modelCaps(modelEdit);
                  const pick = modelChoice(modelEdit, modelOpts);
                  const edited = findModel(modelEdit);
                  const label = edited.label;
                  const storedEndpoint = modelConns[modelEdit]?.endpoint || studioModels.find((item) => item.id === modelEdit)?.endpoint || providerEndpoint(edited.provider);
                  const storedKey = modelKeys[modelEdit] || "";
                  const draft = connDraft.id === modelEdit ? connDraft : { endpoint: storedEndpoint, key: storedKey };
                  const apiModel = vendorModelId(modelEdit);
                  return (
                    <div className="model-opts" role="dialog" aria-label={`${label} options`} style={modelMenuBox ? { bottom: modelMenuBox.bottom, right: modelMenuBox.right + modelMenuBox.width + 8 } : undefined} onClick={(event) => event.stopPropagation()}>
                      <p className="model-opts-title">{label}</p>
                      <p className="model-conn-note">{apiModel ? `API model ${apiModel}` : "No published API model"}</p>
                      <p className="model-group">Context</p>
                      {caps.context.length ? caps.context.map((value) => (
                        <button type="button" key={value} role="menuitemradio" aria-checked={pick.context === value} onClick={() => setModelOpt(modelEdit, { context: value })}>
                          <span>{value}</span>{pick.context === value ? <i aria-hidden="true">✓</i> : null}
                        </button>
                      )) : <p className="model-conn-note">Not published</p>}
                      {caps.effort.length ? (
                        <>
                          <hr />
                          <p className="model-group">Effort</p>
                          {caps.effort.map((value) => (
                            <button type="button" key={value} role="menuitemradio" aria-checked={pick.effort === value} onClick={() => setModelOpt(modelEdit, { effort: value })}>
                              <span>{value}</span>{pick.effort === value ? <i aria-hidden="true">✓</i> : null}
                            </button>
                          ))}
                        </>
                      ) : null}
                      {caps.fast ? (
                        <>
                          <hr />
                          <p className="model-group">Options</p>
                          <button type="button" role="switch" aria-checked={pick.fast} className="model-fast" onClick={() => setModelOpt(modelEdit, { fast: !pick.fast })}>
                            <span>Fast</span><b className={pick.fast ? "toggle is-on" : "toggle"} aria-hidden="true"><em /></b>
                          </button>
                        </>
                      ) : null}
                      <hr />
                      <p className="model-group">API</p>
                      <label className="model-conn">Endpoint
                        <input aria-label={`${label} API endpoint`} value={draft.endpoint} placeholder={PROVIDER_ENDPOINTS[edited.provider] || "https://api.example.com/v1/chat/completions"} spellCheck={false} onChange={(event) => setConnDraft({ id: modelEdit, endpoint: event.target.value, key: draft.key })} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
                      </label>
                      <label className="model-conn">API Key
                        <input aria-label={`${label} API key`} type="password" autoComplete="off" value={draft.key} onChange={(event) => setConnDraft({ id: modelEdit, endpoint: draft.endpoint, key: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); saveModelLink(modelEdit); } }} />
                      </label>
                      <p className="model-conn-note">{t.keyScope}</p>
                      <button type="button" className="model-conn-save" onClick={() => saveModelLink(modelEdit)}>Save</button>
                    </div>
                  );
                })() : null}
              </div>
              <button type="submit" className="run-chip" onClick={(event) => { if (["analyzing", "generating", "modifying", "writing"].includes(processStatus)) { event.preventDefault(); stopStream(); } }}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4.5 3.1v9.8l8.2-4.9z" /></svg>
                {["analyzing", "generating", "modifying", "writing"].includes(processStatus) ? t.stop : t.run}
              </button>
            </div>
          </form>
        </section>
      </div>
      {termOpen ? (
        <section className={`term-panel${bottomFold ? " is-collapsed" : ""}`} style={bottomFold ? undefined : { height: termH }} aria-label="Panel">
          <div className="term-resize" role="separator" aria-orientation="horizontal" aria-label="Resize panel" onPointerDown={dragTerm} />
          <div className="term-tabs" role="tablist">
            {[["problems", t.problems], ["output", t.output], ["debug", t.debug], ["tasks", lang === "zh" || lang === "zh-Hant" ? "任务" : "Tasks"], ["terminal", t.terminalTab]].map(([id, label]) => (
              <span key={id} className={bottomTab === id ? "term-tab is-active" : "term-tab"}>
                <button type="button" role="tab" aria-selected={bottomTab === id} onClick={() => { setBottomFold(false); setBottomTab(id); if (id === "terminal" && !terminals.length) { const picked = terminalTarget(treeMark, treeKind); openTerminal(picked.cwd, picked.label); } }}>{label}</button>
              </span>
            ))}
            {bottomTab === "terminal" ? terminals.map((item) => (
              <span key={item.id} className={item.id === termActive ? "term-tab is-active" : "term-tab"}>
                <button type="button" role="tab" aria-selected={item.id === termActive} onClick={() => { setBottomFold(false); setTermActive(item.id); }}>{terminalTitle(item)}</button>
                <button type="button" className="tab-close" aria-label={`Close terminal ${terminalTitle(item)}`} onClick={() => closeTerminal(item.id)}>×</button>
              </span>
            )) : null}
            <div className="term-tools">
              {bottomTab === "terminal" ? (
                <>
                  <button type="button" title="⌃⇧`" aria-label={lang === "zh" || lang === "zh-Hant" ? "新建终端" : "New Terminal"} onClick={newTerminal}><TermIcon name="plus" /></button>
                  <button type="button" title="⌃⇧L" aria-label={lang === "zh" || lang === "zh-Hant" ? "终端列表" : "Terminal list"} aria-expanded={termMenu === "list"} onClick={() => setTermMenu((menu) => (menu === "list" ? "" : "list"))}><TermIcon name="down" /></button>
                  <button type="button" title="⌘\\" aria-label={lang === "zh" || lang === "zh-Hant" ? "拆分终端" : "Split Terminal"} onClick={splitTerminal}><TermIcon name="split" /></button>
                  <button type="button" title="⌘⇧⌫" aria-label={lang === "zh" || lang === "zh-Hant" ? "终止终端" : "Kill Terminal"} disabled={!termActive} onClick={() => { if (termActive) closeTerminal(termActive); setTermMenu(""); }}><TermIcon name="trash" /></button>
                  <button type="button" aria-label={lang === "zh" || lang === "zh-Hant" ? "更多操作" : "More actions"} aria-expanded={termMenu === "more"} onClick={() => setTermMenu((menu) => (menu === "more" ? "" : "more"))}><TermIcon name="more" /></button>
                </>
              ) : null}
              <button type="button" className="term-fold" title="⌘⇧J" aria-label={bottomFold ? "Expand panel" : "Collapse panel"} aria-expanded={!bottomFold} onClick={() => { setTermMenu(""); setBottomFold((folded) => !folded); }}><TermIcon name={bottomFold ? "down" : "up"} /></button>
              <button type="button" title="⌘J" aria-label={lang === "zh" || lang === "zh-Hant" ? "关闭面板" : "Close panel"} onClick={() => { setTermMenu(""); setTermOpen(false); }}><TermIcon name="close" /></button>
              {termMenu === "list" ? (
                <div className="term-menu" role="menu" aria-label={lang === "zh" || lang === "zh-Hant" ? "终端列表" : "Terminal list"}>
                  {terminals.map((item) => (
                    <button type="button" role="menuitemradio" aria-checked={item.id === termActive} key={item.id} onClick={() => { setTermActive(item.id); setBottomFold(false); setTermMenu(""); }}>{terminalTitle(item)}</button>
                  ))}
                  <button type="button" role="menuitem" onClick={newTerminal}><span>{lang === "zh" || lang === "zh-Hant" ? "新建终端" : "New Terminal"}</span><kbd>⌃⇧`</kbd></button>
                </div>
              ) : null}
              {termMenu === "more" ? (
                <div className="term-menu" role="menu" aria-label={lang === "zh" || lang === "zh-Hant" ? "更多操作" : "More actions"}>
                  <button type="button" role="menuitem" disabled={!termActive} onClick={clearTerminal}><span>{lang === "zh" || lang === "zh-Hant" ? "清空终端" : "Clear Terminal"}</span><kbd>⌘K</kbd></button>
                  <button type="button" role="menuitem" disabled={!termActive} onClick={() => { if (termActive) closeTerminal(termActive); setTermMenu(""); }}><span>{lang === "zh" || lang === "zh-Hant" ? "终止终端" : "Kill Terminal"}</span><kbd>⌘⇧⌫</kbd></button>
                  <button type="button" role="menuitem" onClick={() => { setTermMenu(""); setTermOpen(false); }}><span>{lang === "zh" || lang === "zh-Hant" ? "关闭面板" : "Close panel"}</span><kbd>⌘J</kbd></button>
                </div>
              ) : null}
            </div>
          </div>
          {bottomTab === "debug" ? (
            <div className="term-body debug-pane">
              <h4>{lang === "zh" || lang === "zh-Hant" ? "监视" : "Watch"}</h4>
              <form className="debug-watch-form" onSubmit={(event) => {
                event.preventDefault();
                const name = watchDraft.trim();
                if (!/^[\w.+\-*/%<>=!()'"[\], ]+$/.test(name) || name.length > 80) return;
                setWatches((list) => (list.includes(name) ? list : [...list, name].slice(0, 12)));
                setWatchDraft("");
              }}>
                <input aria-label={lang === "zh" || lang === "zh-Hant" ? "监视表达式" : "Watch expression"} value={watchDraft} placeholder="name" onChange={(event) => setWatchDraft(event.target.value)} />
              </form>
              {watches.length ? (
                <ul className="debug-watch">
                  {watches.map((name) => (
                    <li key={name}><span>{name}</span><em>{Object.prototype.hasOwnProperty.call(watchLive, name) ? watchLive[name] : watchValue(debugAt?.locals, name)}</em><button type="button" onClick={() => setWatches((list) => list.filter((item) => item !== name))}>×</button></li>
                  ))}
                </ul>
              ) : <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "添加表达式，暂停时计算它的值。例如 name 或 count + 1。" : "Add an expression to evaluate while paused. For example, name or count + 1."}</p>}
              <h4>{lang === "zh" || lang === "zh-Hant" ? "调用栈" : "Call stack"}</h4>
              {(debugAt?.stack || stackHold) ? (
                <div className="debug-stack">
                  {!debugAt?.stack && stackHold ? <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "上次暂停" : "Last pause"}</p> : null}
                  {(debugAt?.stack || stackHold).split("\n").filter(Boolean).map((row) => {
                    const match = row.match(/^(.*):(\d+)(?:\s+(\S+))?$/);
                    const rel = match ? (debugPath(match[1]) || match[1]) : row;
                    const lineNo = match ? Number(match[2]) : 1;
                    return <button type="button" key={row} onClick={() => { const path = debugPath(match?.[1] || ""); if (path) { openFile(path); setCursorPos({ ln: lineNo, col: 1 }); } }}>{rel}{match?.[3] ? ` ${match[3]}` : ""}</button>;
                  })}
                </div>
              ) : fileOutline.length ? (
                <div className="debug-stack">
                  {fileOutline.map((item) => (
                    <button type="button" key={`${item.path}:${item.line}:${item.name}`} onClick={() => { openFile(item.path); setCursorPos({ ln: item.line, col: 1 }); }}>{item.name}:{item.line} {item.detail}</button>
                  ))}
                </div>
              ) : <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "没有暂停的帧。" : "No paused frame."}</p>}
              {debugAt ? (
                <>
                  <p>{debugAt.path}:{debugAt.line} / {debugAt.total}</p>
                  {debugAt.message ? <p>{debugAt.message}</p> : null}
                  <pre>{String(files[debugAt.path] || "").split("\n")[debugAt.line - 1] || ""}</pre>
                  {debugAt.locals ? <pre>{debugAt.locals}</pre> : null}
                  {debugAt.output ? <pre>{debugAt.output}</pre> : null}
                  <button type="button" onClick={continueDebug}>Continue</button>
                  <button type="button" onClick={stepDebug}>Step</button>
                  <button type="button" onClick={stopDebug}>Stop</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => startDebug()}>{lang === "zh" || lang === "zh-Hant" ? "开始调试" : "Start debugging"}</button>
                  {ready.entryPath ? (
                <div className="debug-stack">
                  <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "入口已就绪。调试从这一行开始。" : "Entry is ready. Debug starts on this line."}</p>
                  <button type="button" onClick={() => { openFile(ready.entryPath); setCursorPos({ ln: ready.entryLine, col: 1 }); revealMatch(ready.entryLine, ready.entryName); }}>{ready.entryPath}:{ready.entryLine} {ready.entryName}</button>
                </div>
              ) : <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "这个项目还没有可调试的入口。" : "This project has no entry to debug."}</p>}
                </>
              )}
            </div>
          ) : bottomTab === "tasks" ? (
            <div className="term-body task-list">
              {studioTasks.length ? studioTasks.map((task) => (
                <div className="task-row" key={task.id}>
                  <span><strong>{task.label}</strong><small>{task.detail}</small></span>
                  <button type="button" onClick={() => runProjectTask(task)}>{lang === "zh" || lang === "zh-Hant" ? "运行" : "Run"}</button>
                </div>
              )) : <p className="muted">{lang === "zh" || lang === "zh-Hant" ? "没有来自 package.json、tasks.json 或 skill.yaml 的任务。" : "No tasks from package.json, tasks.json, or skill.yaml."}</p>}
              {taskNote ? <p>{taskNote}</p> : null}
            </div>
          ) : bottomTab === "output" ? (
            <div className="term-body process-host">
              <ProcessBoard status={processStatus} busy={busy} everRan={everRan} lastRunAt={lastRunAt} duration={runDuration} runs={runStats.runs} okCount={runStats.ok} outputChange={outputChange} runOutput={runOutput} fileName={(active || "main.py").split("/").pop()} log={log} logRef={logRef} logMark={logMark} lanes={lanes} onClear={() => { setLog([]); setRunOutput(null); }} copy={t} onOpen={(path, line) => { if (filesRef.current[path] != null) { openFile(path); if (line) setCursorPos({ ln: line, col: 1 }); } }} />
            </div>
          ) : bottomTab === "terminal" ? (
            <div className={termSplit && termSplit !== termActive && terminals.some((item) => item.id === termSplit) ? "term-split" : "term-single"}>
              {(termSplit && termSplit !== termActive && terminals.some((item) => item.id === termSplit) ? [termActive, termSplit] : [termActive]).map((id) => {
                const tab = terminals.find((item) => item.id === id);
                const focused = id === termActive;
                return (
                  <form key={id || "empty"} className={`term-body term-pane${focused ? " is-on" : ""}`} onSubmit={focused ? runTermLine : (event) => event.preventDefault()} onMouseDown={() => { if (id && !focused) setTermActive(id); }} onMouseUp={(event) => { if (!focused || event.button !== 0 || event.target.closest("input, button, a")) return; const selected = window.getSelection(); if (selected && !selected.isCollapsed && event.currentTarget.contains(selected.anchorNode)) return; event.currentTarget.querySelector("input")?.focus(); }} onContextMenu={(event) => { if (!focused) return; event.preventDefault(); event.stopPropagation(); setMenu({ kind: "terminal", x: event.clientX, y: event.clientY, selected: terminalSelectionText() }); }} onPaste={(event) => { if (event.target?.matches?.("input")) return; const text = event.clipboardData?.getData("text/plain") || event.clipboardData?.getData("text") || ""; if (!text) return; event.preventDefault(); insertTermPaste(text, event.currentTarget.querySelector("input")); }}>
                    {(tab?.lines || ["Open a folder, then run pwd or ls."]).map((line, index) => (
                      <div key={`${index}-${line}`}>{termPieces(line).map((part, partIndex) => <span key={partIndex} className={part.cls}>{part.text}</span>)}</div>
                    ))}
                    {focused ? (
                      <label className="term-prompt">
                        <span className="term-cwd">{tab?.env ? `(${tab.env}) ` : ""}{terminalTitle(tab)}$</span>
                        <span className="term-entry">
                          <input aria-label="Terminal input" value={termLine} onChange={(event) => setTermLine(event.target.value)} onPaste={(event) => { const text = event.clipboardData?.getData("text/plain") || event.clipboardData?.getData("text") || ""; if (!text) return; event.preventDefault(); insertTermPaste(text, event.target); }} />
                          <i className="term-caret" aria-hidden="true" />
                        </span>
                      </label>
                    ) : null}
                  </form>
                );
              })}
            </div>
          ) : (
            <div className="term-body">
              {bottomTab === "problems" ? (
                shownProblems.length ? shownProblems.map((item) => (
                  <button type="button" key={item.id} className="problem-row" onClick={() => { openFile(item.path); setEditing(true); setCursorPos({ ln: item.line, col: 1 }); }}>{item.path}:{item.line} {item.message}</button>
                )) : <div>No problems</div>
              ) : log.length ? log.map((item) => (
                <div key={item.id}>{item.at} {logBadge(item)} {item.text}</div>
              )) : <div>No output yet</div>}
            </div>
          )}
        </section>
      ) : null}
      </div>
      <footer className="status-bar">
        <span className="status-meta">
          <span className="status-branch">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 2.2a1.5 1.5 0 0 0-1 2.6v5.4a1.5 1.5 0 1 0 1.1 0V8c.5.4 1.2.6 2 .6h1.2a1.5 1.5 0 1 0 0-1.1H7c-.6 0-1.1-.2-1.2-.5V4.8A1.5 1.5 0 0 0 5 2.2z" /></svg>
            main*
          </span>
          {log.some((item) => logBadge(item) === "ERROR") ? <button type="button" className="count-bad" aria-label="Errors" onClick={() => setProblemsOpen(true)}>{log.filter((item) => logBadge(item) === "ERROR").length}</button> : null}
          <span className="status-toast" role="status">{status}</span>
        </span>
        <span className="status-meta">
          <span className="py-env">
            <button type="button" aria-label="Python environment" aria-expanded={pythonOpen} onClick={(event) => { event.stopPropagation(); setPythonOpen((open) => !open); }}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M7.1 1.5c-2.3.1-3.3 1.1-3.3 2.8v1.6h3.4v.6H2.7C1.5 6.5.5 7.4.5 8.8c0 1.3.8 2.2 2 2.4h1.4V9.9c0-1.2 1-2.3 2.4-2.3h3.1c1.1 0 2-.8 2-2.1V4.3c0-1.7-1-2.7-3.2-2.8H7.1zm.3 1.4a.7.7 0 1 1 0 1.4.7.7 0 0 1 0-1.4zM8.9 14.5c2.3-.1 3.3-1.1 3.3-2.8V9.9H8.8v-.6h4.5c1.2 0 2.2-.9 2.2-2.3 0-1.3-.8-2.2-2-2.4H12V6.1c0 1.2-1 2.3-2.4 2.3H6.5c-1.1 0-2 .8-2 2.1v2.2c0 1.7 1 2.7 3.2 2.8h1.2zm-.3-1.4a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4z" /></svg>
              {(() => { const env = pythons.find((item) => item.id === pythonId); return env ? `Python ${env.version} (${env.kind}: ${env.name})` : "Python"; })()}
            </button>
            {pythonOpen ? (
              <div className="py-menu" role="menu" aria-label="Local Python environments" onClick={(event) => event.stopPropagation()}>
                {pythons.map((item) => (
                  <button type="button" role="menuitemradio" aria-checked={item.id === pythonId} className={item.id === pythonId ? "is-on" : ""} key={item.id} onClick={() => { setPythonId(item.id); setPythonOpen(false); setStatus(`Using ${item.name}`); }}>
                    <strong>{item.name}</strong>
                    <span>{item.kind} · Python {item.version}</span>
                  </button>
                ))}
                <button type="button" onClick={() => { setPythonOpen(false); setStatus("Environment list refreshed"); }}>Refresh</button>
                <button type="button" onClick={() => { setPythonOpen(false); setDialog("conda"); }}>Add Conda Environment</button>
                <button type="button" onClick={() => { setPythonOpen(false); setDialog("envs"); }}>Select Interpreter</button>
              </div>
            ) : null}
          </span>
          <span>Ln {cursorPos.ln}, Col {cursorPos.col}</span>
          <span>{encoding}</span>
          <span>{langLabel(active)}</span>
          <button type="button" className="icon-btn" aria-label="Notifications"><svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4 6.5a4 4 0 0 1 8 0c0 2.2.6 3.2 1 3.8H3c.4-.6 1-1.6 1-3.8zM6.6 12.2a1.6 1.6 0 0 0 2.8 0" /></svg></button>
        </span>
      </footer>
      {menu?.kind === "terminal" ? (
        <div className="context-menu term-context" role="menu" style={{ left: Math.max(8, Math.min(menu.x, window.innerWidth - 240)), top: Math.max(8, Math.min(menu.y, window.innerHeight - 340)) }} onClick={(event) => event.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => { const text = menu.selected || document.querySelector(".term-pane.is-on")?.innerText || ""; if (text.trim()) void writeClipboard(text); setMenu(null); setStatus(lang === "zh" || lang === "zh-Hant" ? "已复制" : "Copied"); }}><span>{lang === "zh" || lang === "zh-Hant" ? "复制" : "Copy"}</span><kbd>⌘C</kbd></button>
          <button type="button" role="menuitem" onClick={() => { setMenu(null); void pasteIntoTerminal(); }}><span>{lang === "zh" || lang === "zh-Hant" ? "粘贴" : "Paste"}</span><kbd>⌘V</kbd></button>
          <button type="button" role="menuitem" onClick={() => { const pane = document.querySelector(".term-pane.is-on"); if (pane) { const range = document.createRange(); range.selectNodeContents(pane); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); } setMenu(null); }}><span>{lang === "zh" || lang === "zh-Hant" ? "全选" : "Select All"}</span><kbd>⌘A</kbd></button>
          <button type="button" role="menuitem" onClick={() => { const cwd = terminals.find((item) => item.id === termActive)?.cwd || "."; void writeClipboard(cwd); setMenu(null); setStatus(lang === "zh" || lang === "zh-Hant" ? "已复制路径" : "Copied the path"); }}><span>{lang === "zh" || lang === "zh-Hant" ? "复制路径" : "Copy Path"}</span><kbd>⌘⇧C</kbd></button>
          <hr />
          <button type="button" role="menuitem" onClick={() => { clearTerminal(); setMenu(null); }}><span>{lang === "zh" || lang === "zh-Hant" ? "清空" : "Clear"}</span><kbd>⌘K</kbd></button>
          <button type="button" role="menuitem" onClick={() => { setMenu(null); newTerminal(); }}><span>{lang === "zh" || lang === "zh-Hant" ? "新建终端" : "New Terminal"}</span><kbd>⌃⇧`</kbd></button>
          <button type="button" role="menuitem" onClick={() => { setMenu(null); splitTerminal(); }}><span>{lang === "zh" || lang === "zh-Hant" ? "拆分终端" : "Split Terminal"}</span><kbd>⌘\</kbd></button>
          <button type="button" role="menuitem" disabled={!termActive} onClick={() => { if (termActive) closeTerminal(termActive); setMenu(null); }}><span>{lang === "zh" || lang === "zh-Hant" ? "终止终端" : "Kill Terminal"}</span><kbd>⌘⇧⌫</kbd></button>
        </div>
      ) : menu?.kind === "rail" ? (
        <div className="context-menu rail-menu" role="menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => openRail("files")}><span>{t.filesRail}</span><kbd>⌘⇧1</kbd></button>
          <button type="button" role="menuitem" onClick={() => openRail("search")}><span>{t.searchRail}</span><kbd>⌘⇧2</kbd></button>
          <button type="button" role="menuitem" onClick={() => openRail("source")}><span>{t.source}</span><kbd>⌘⇧3</kbd></button>
          <button type="button" role="menuitem" onClick={() => openRail("extensions")}><span>{t.extensions}</span><kbd>⌘⇧4</kbd></button>
          <button type="button" role="menuitem" onClick={() => openRail("github")}><span>{t.github}</span><kbd>⌘⇧5</kbd></button>
          <hr />
          <button type="button" role="menuitem" onClick={() => { setMenu(null); setRail("files"); setShowExplorer(true); startTreePrompt("file"); }}><span>{t.newFile}</span><kbd>⌘N</kbd></button>
          <button type="button" role="menuitem" onClick={() => actionsRef.current.newFolder()}><span>{t.newFolder}</span><kbd>⌥⌘N</kbd></button>
          <button type="button" role="menuitem" onClick={() => actionsRef.current.collapseAll()}><span>{t.collapseAll}</span><kbd>⌥⌘[</kbd></button>
          <hr />
          <button type="button" role="menuitem" onClick={() => actionsRef.current.openSettings()}><span>{t.settings}</span><kbd>⌘,</kbd></button>
          <button type="button" role="menuitem" onClick={() => actionsRef.current.openPython()}><span>{t.pyManager}</span><kbd>⌥⌘P</kbd></button>
          <button type="button" role="menuitem" onClick={() => actionsRef.current.openDatabases()}><span>{t.databases}</span><kbd>⌥⌘D</kbd></button>
          <button type="button" role="menuitem" onClick={() => actionsRef.current.openShortcuts()}><span>{t.shortcuts}</span><kbd>⌥⌘/</kbd></button>
        </div>
      ) : menu?.sample ? (
        <div className="context-menu tree-menu" role="menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
          <button type="button" role="menuitem" disabled={!menu.path} onClick={openFromMenu}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M3 8h8M8 4.5 11.5 8 8 11.5" /></svg>{t.openItem}</span><kbd>⌘↓</kbd></button>
          <button type="button" role="menuitem" onClick={() => { setMenu(null); startTreePrompt("file"); }}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4 2.5h5l3 3V13.5H4zM9 2.5V6h3" /></svg>{t.newFile}</span><kbd>⌘N</kbd></button>
          <button type="button" role="menuitem" onClick={() => { setMenu(null); startTreePrompt("folder"); }}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M2.5 4.5h4l1.2 1.3h5.8V13H2.5z" /></svg>{t.newFolder}</span><kbd>⇧⌘N</kbd></button>
          <hr />
          <button type="button" role="menuitem" disabled={!menu.path} onClick={() => { const path = menu.path; setMenu(null); setTreePrompt({ mode: "rename", path, parent: parentOf(path), value: path.split("/").pop() }); }}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M9.2 3.2 12.8 6.8 6 13.5H2.5V10z" /></svg>{t.rename}</span><kbd>F2</kbd></button>
          <button type="button" role="menuitem" disabled={!menu.path} onClick={() => duplicateEntry(menu.path, menu.kind)}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M6 3.5h6.5V12H6zM3.5 6v6.5H10" /></svg>{t.duplicate}</span><kbd>⌘D</kbd></button>
          <button type="button" role="menuitem" disabled={!menu.path} onClick={deleteFromMenu}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.6 8h4.8l.6-8" /></svg>{t.delete}</span><kbd>⌫</kbd></button>
          <hr />
          <button type="button" role="menuitem" onClick={() => { const picked = terminalTarget(menu.path, menu.kind); setMenu(null); openTerminal(picked.cwd, picked.label); setBottomTab("terminal"); setBottomFold(false); setTermOpen(true); }}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M3 4.5h10v7H3zM5 7l2 1.5L5 10M8.5 10H11" /></svg>{t.terminal}</span><kbd>⇧⌘`</kbd></button>
          <button type="button" role="menuitem" onClick={() => copyTreePath(menu.path, false)}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M6 5.5h6.5V13H6zM3.5 3h6.5v2" /></svg>{t.copyPath}</span><kbd>⇧⌘C</kbd></button>
          <button type="button" role="menuitem" onClick={() => copyTreePath(menu.path, true)}><span><svg className="menu-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M6 5.5h6.5V13H6zM3.5 3h6.5v2" /></svg>{t.copyRelative}</span><kbd>⌥⌘C</kbd></button>
          <button type="button" role="menuitem" disabled={!menu.path} onClick={() => copyEntryName(menu.path)}><span>{t.copyName}</span><kbd>⌥⌘.</kbd></button>
          {menu.kind === "file" ? <button type="button" role="menuitem" onClick={() => copyEntryContents(menu.path)}><span>{t.copyContents}</span><kbd>⌥⇧⌘C</kbd></button> : null}
          <hr />
          <button type="button" role="menuitem" onClick={findFromMenu}><span>{t.findHere}</span><kbd>⌥⌘F</kbd></button>
          <button type="button" role="menuitem" onClick={collapseFromMenu}><span>{menu.kind === "dir" && menu.path ? t.collapse : t.collapseAll}</span><kbd>⌥⌘[</kbd></button>
          <hr />
          <button type="button" role="menuitem" onClick={() => { setMenu(null); setDbEditing(""); setDbTest(null); setDbOpen(true); }}><span>{t.addSource}</span><kbd>⌥⌘D</kbd></button>
          {menu.kind === "file" ? <button type="button" role="menuitem" onClick={() => { const path = menu.path; const text = String(filesRef.current[path] || "").slice(0, 4000); setContexts((current) => [...current, { id: uid(), kind: "file", name: path, text }]); setMenu(null); setStatus(`Added context ${path}`); }}><span>Add as context</span><kbd>⌥⌘K</kbd></button> : null}
        </div>
      ) : menu?.kind === "source" ? (
        <div className="context-menu" role="menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => { const db = menu.db; setMenu(null); setDbEditing(db.id); setDbForm({ name: db.name, type: db.type, host: db.host, port: db.port, database: db.database, user: db.user || "", password: db.password || "" }); setDbTest(null); setDbOpen(true); }}>Edit connection</button>
          <button type="button" role="menuitem" onClick={async () => { const result = await probeDatabase(menu.db); setMenu(null); setLog((items) => [...items, { id: uid(), at: clock(), badge: result.ok ? "DB" : "ERROR", text: result.message, kind: "status", tool: result.ok ? "db" : "fail" }]); setStatus(result.message); }}>Test connection</button>
          <button type="button" role="menuitem" onClick={() => { rememberDatabases(databases.filter((item) => item.id !== menu.db.id)); setMenu(null); }}>Remove connection</button>
        </div>
      ) : menu ? (
        <div className="context-menu" role="menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => { openProjectFile(menu.projectId, menu.path); setMenu(null); }}>Open</button>
          <button type="button" role="menuitem" onClick={() => { setRenamePath(menu.path); setRenameValue(menu.path.split("/").pop()); setMenu(null); }}>Rename</button>
          <button type="button" role="menuitem" onClick={deleteFromMenu}>Delete</button>
        </div>
      ) : null}
      {confirm?.kind === "delete" ? (
        <div className="modal-back" role="dialog" aria-label="Confirm delete">
          <div className="modal-card">
            <p>{confirm.step < 2 ? `Delete ${confirm.path}?` : `Delete ${confirm.path} now?`}</p>
            <button type="button" onClick={onConfirmYes}>Delete</button>
            <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
          </div>
        </div>
      ) : null}
      {dbOpen ? (
        <div className="modal-back" role="presentation" onClick={() => setDbOpen(false)}>
          <form className="modal-card model-dialog" role="dialog" aria-label="Add database" onClick={(event) => event.stopPropagation()} onSubmit={saveDatabase}>
            <strong>Add database connection</strong>
            <label>Name<input aria-label="Connection name" value={dbForm.name} onChange={(event) => setDbForm((form) => ({ ...form, name: event.target.value }))} /></label>
            <label>Type
              <select aria-label="Database type" value={dbForm.type} onChange={(event) => {
                const type = event.target.value;
                const ports = { PostgreSQL: "5432", MySQL: "3306", SQLite: "", MongoDB: "27017", Redis: "6379", Elasticsearch: "9200" };
                setDbForm((form) => ({ ...form, type, port: ports[type] ?? form.port }));
              }}>
                {["PostgreSQL", "MySQL", "SQLite", "MongoDB", "Redis"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label>Host<input aria-label="Host" value={dbForm.host} onChange={(event) => setDbForm((form) => ({ ...form, host: event.target.value }))} /></label>
            <label>Port<input aria-label="Port" value={dbForm.port} onChange={(event) => setDbForm((form) => ({ ...form, port: event.target.value }))} /></label>
            <label>Database<input aria-label="Database name" value={dbForm.database} onChange={(event) => setDbForm((form) => ({ ...form, database: event.target.value }))} /></label>
            <label>User<input aria-label="User" value={dbForm.user} onChange={(event) => setDbForm((form) => ({ ...form, user: event.target.value }))} /></label>
            <label>Password<input aria-label="Password" type="password" autoComplete="off" value={dbForm.password} onChange={(event) => setDbForm((form) => ({ ...form, password: event.target.value }))} /></label>
            {dbTest ? <p className={dbTest.ok ? "pass" : "fail"}>{dbTest.message}{dbTest.schema?.length ? ` · ${dbTest.schema.map((table) => table.name).join(", ")}` : ""}</p> : null}
            <p className="muted">The password stays on this page and is not saved.</p>
            {databases.length ? <div className="context-row">{databases.map((item) => <span key={item.id} className="context-chip">{item.name}<button type="button" aria-label={`Remove ${item.name}`} onClick={() => rememberDatabases(databases.filter((entry) => entry.id !== item.id))}>Remove</button></span>)}</div> : null}
            <div>
              <button type="button" onClick={async () => setDbTest(await probeDatabase(dbForm))}>Test connection</button>
              <button type="button" onClick={async () => { const result = await probeDatabase(dbForm); setDbTest(result); if (result.ok) setContexts((current) => [...current, { id: uid(), kind: "db", name: dbForm.name, db: { ...dbForm, schema: result.schema }, text: result.schema.map((table) => table.name).join(", ") }]); }}>Use as context</button>
              <button type="submit">Save</button>
              <button type="button" onClick={() => setDbOpen(false)}>Cancel</button>
            </div>
          </form>
        </div>
      ) : null}
      {addModelOpen ? (
        <div className="modal-back" role="presentation" onClick={() => setAddModelOpen(false)}>
          <form className="modal-card model-dialog" role="dialog" aria-label="Add model" onClick={(event) => event.stopPropagation()} onSubmit={saveExtraModel}>
            <strong>Add Model</strong>
            <label>Name<input aria-label="Model name" value={modelForm.name} onChange={(event) => setModelForm((form) => ({ ...form, name: event.target.value }))} /></label>
            <label>Provider
              <select aria-label="Provider" value={modelForm.provider} onChange={(event) => setModelForm((form) => ({ ...form, provider: event.target.value }))}>
                {["xAI", "OpenAI", "Anthropic", "Google", "DeepSeek", "Alibaba", "Mistral", "Moonshot", "Custom"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label>API Endpoint<input aria-label="API endpoint" value={modelForm.endpoint} placeholder={PROVIDER_ENDPOINTS[modelForm.provider] || "https://api.example.com/v1/chat/completions"} onChange={(event) => setModelForm((form) => ({ ...form, endpoint: event.target.value }))} /></label>
            <label>API Key<input aria-label="API key" type="password" autoComplete="off" value={modelForm.key} onChange={(event) => setModelForm((form) => ({ ...form, key: event.target.value }))} /></label>
            <p className="token-bill">{t.tokenBill}</p>
            <div className="mode-checks">
              {STUDIO_MODES.map((item) => (
                <label key={item.id}><input type="checkbox" checked={modelForm.modes.includes(item.id)} onChange={() => setModelForm((form) => ({ ...form, modes: form.modes.includes(item.id) ? form.modes.filter((id) => id !== item.id) : [...form.modes, item.id] }))} />{item.label}</label>
              ))}
            </div>
            <div>
              <button type="button" onClick={() => setAddModelOpen(false)}>Cancel</button>
              <button type="submit" className="run-chip" disabled={!modelForm.name.trim() || !modelForm.modes.length}>Add</button>
            </div>
          </form>
        </div>
      ) : null}
      {welcome ? (
        <div className="welcome-screen">
          <h2>Skill Studio</h2>
          <p>Open a skill project or create a new one.</p>
          <button type="button" onClick={() => setDialog("project")}>New Project</button>
          <button type="button" onClick={() => setDialog("disk")}>Open Project</button>
          <button type="button" onClick={() => mountSkill("my-skill", "skill", "my-skill")}>Reopen my-skill</button>
        </div>
      ) : null}
      {problemsOpen ? (
        <section className="problems-panel is-anchored" aria-label="Problems" style={problemsBox || undefined} onClick={(event) => event.stopPropagation()}>
          <header><strong>Problems</strong><button type="button" onClick={() => setProblemsOpen(false)}>Close</button></header>
          {shownProblems.length ? shownProblems.map((item) => <button type="button" key={item.id} className="problem-row" onClick={() => { setProblemsOpen(false); openFile(item.path); setEditing(true); setCursorPos({ ln: item.line, col: 1 }); }}>{item.path}:{item.line} {item.message}</button>) : <p>No problems.</p>}
        </section>
      ) : null}
      {loginOpen ? (
        <div className="palette-backdrop" onClick={() => { if (!loginBusy) closeStudioLogin(); }}>
          <form className="studio-dialog studio-login" role="dialog" aria-label={loginCopy() ? "登录" : "Sign in"} onClick={(event) => event.stopPropagation()} onSubmit={submitStudioLogin}>
            <button type="button" className="login-close" aria-label={loginCopy() ? "关闭" : "Close"} onClick={closeStudioLogin}>×</button>
            <div className="login-heading">
              <h2>WealthGuide</h2>
              <p>{loginCopy() ? "登录您的 WealthGuide 账户" : "Sign in to your WealthGuide account"}</p>
            </div>
            {loginStep === "activation" || loginStep === "forgot-sent" ? (
              <div className="login-note">
                <strong>{loginStep === "activation" ? (loginCopy() ? "激活邮件已发送" : "Activation email sent") : (loginCopy() ? "请查收邮件" : "Check your email")}</strong>
                <p>{loginStep === "activation" ? (loginCopy() ? `我们已向 ${loginActivation} 发送账户激活链接。请先完成邮箱激活，然后再登录。` : `We sent an activation link to ${loginActivation}. Please activate your account before logging in.`) : (loginCopy() ? "如果该邮箱已注册，你将收到密码重置邮件。" : "If this email is registered, a reset message is on the way.")}</p>
                {loginStep === "activation" ? <button type="button" onClick={resendActivation} disabled={loginBusy}>{loginBusy ? (loginCopy() ? "发送中" : "Sending") : (loginCopy() ? "重新发送激活邮件" : "Resend activation email")}</button> : null}
                <button type="button" className="login-link" onClick={() => { setLoginError(""); setLoginActivation(""); setLoginStep(loginStep === "activation" ? "email" : "password"); }}>{loginCopy() ? "返回登录" : "Back to sign in"}</button>
                {loginError ? <p className="login-alert" role="alert">{loginError}</p> : null}
              </div>
            ) : (
              <>
                {loginStep === "email" ? (
                  <>
                    <button type="button" className="login-google" aria-label={loginCopy() ? "使用 Google 登录" : "Continue with Google"} onClick={startGoogleLogin} disabled={loginBusy}>
                      <svg viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.4h4.8c-.2 1.1-.8 2.1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z"/><path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3C2.4 16 5.5 18 9 18z"/><path fill="#FBBC05" d="M3.9 10.7c-.2-.6-.3-1.1-.3-1.7s.1-1.2.3-1.7V5H.9C.3 6.2 0 7.6 0 9s.3 2.8.9 4l3-2.3z"/><path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3l2.6-2.6C13.5.9 11.4 0 9 0 5.5 0 2.4 2 0.9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z"/></svg>
                    </button>
                    {loginError ? <button type="button" className="login-retry" onClick={startGoogleLogin} disabled={loginBusy}>{loginCopy() ? "重试 Google 登录" : "Retry Google sign-in"}</button> : null}
                    <div className="login-divider"><span>{loginCopy() ? "或通过以下方式登录" : "or continue with"}</span></div>
                  </>
                ) : null}
                <label className="login-field">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M2.2 3.6h11.6v8.8H2.2z"/><path fill="none" stroke="currentColor" strokeWidth="1.3" d="m2.5 4.1 5.5 4.2 5.5-4.2"/></svg>
                  <input aria-label={loginCopy() ? "请输入邮箱地址" : "Enter your email address"} type="email" autoComplete="email" placeholder={loginCopy() ? "请输入邮箱地址" : "Enter your email address"} value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} />
                </label>
                {loginStep === "password" ? (
                  <label className="login-field">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.2" y="7" width="9.6" height="6.2" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.3"/><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7"/></svg>
                    <input aria-label={loginCopy() ? "请输入密码" : "Enter your password"} type="password" autoComplete={loginExists ? "current-password" : "new-password"} placeholder={loginCopy() ? "请输入密码" : "Enter your password"} value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} />
                  </label>
                ) : null}
                {loginStep === "password" && loginExists ? <button type="button" className="login-link" onClick={() => { setLoginError(""); setLoginStep("forgot"); }}>{loginCopy() ? "忘记密码？" : "Forgot password?"}</button> : null}
                {loginError ? <p className="login-alert" role="alert">{loginError}</p> : null}
                <button type="submit" className="login-submit" disabled={loginBusy || (loginStep !== "forgot" && !loginToken)}>{loginBusy ? (loginCopy() ? "处理中..." : "Processing...") : (loginStep === "forgot" ? (loginCopy() ? "发送重置邮件" : "Send reset email") : loginStep === "password" ? (loginExists ? (loginCopy() ? "登录" : "Sign In") : (loginCopy() ? "注册" : "Sign Up")) : (loginCopy() ? "继续" : "Continue"))}</button>
                {loginStep !== "forgot" ? (
                  <div className={`login-verify${loginVerify === "success" && loginToken ? " is-success" : ""}`}>
                    <span>{loginCopy() ? "人机验证" : "Human verification"}</span>
                    <div ref={loginWidget} />
                    {loginVerify === "success" && loginToken ? <p>{loginCopy() ? "验证已通过" : "Verification complete"}</p> : loginVerify === "error" ? <p>{loginCopy() ? "验证组件加载超时或被拦截，请检查网络或浏览器扩展后重试。" : "Verification could not load. Check your connection or blocking extensions, then retry."}</p> : loginVerify === "loading" ? <p>{loginCopy() ? "正在加载安全验证…" : "Loading security verification…"}</p> : null}
                  </div>
                ) : null}
                {loginStep !== "email" ? <button type="button" className="login-link" onClick={() => { setLoginStep(loginStep === "forgot" ? "password" : "email"); setLoginError(""); }} disabled={loginBusy}>{loginCopy() ? "返回" : "Back"}</button> : null}
                <p className="login-foot">{loginCopy() ? "服务条款  ·  隐私政策  ·  ©2026 WealthGuide" : "Terms of Service  ·  Privacy Policy  ·  ©2026 WealthGuide"}</p>
              </>
            )}
          </form>
        </div>
      ) : null}
      {palette ? (
        <div className="palette-backdrop" onClick={() => setPalette(false)}>
        <div className="palette-overlay" role="dialog" aria-label="Command palette" onClick={(event) => event.stopPropagation()}>
          <button type="button" className="palette-close" aria-label="Close" onClick={() => setPalette(false)}>×</button>
          <input aria-label="Command" autoFocus value={paletteQuery} placeholder="Type a command" onChange={(event) => { setPaletteQuery(event.target.value); setPaletteIndex(0); }} onKeyDown={(event) => {
            if (event.key === "ArrowDown") { event.preventDefault(); setPaletteIndex((index) => Math.min(paletteItems.length - 1, index + 1)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setPaletteIndex((index) => Math.max(0, index - 1)); }
            if (event.key === "Enter") { event.preventDefault(); const item = paletteItems[paletteIndex]; if (item) { setPalette(false); item[3](); } }
            if (event.key === "Escape") setPalette(false);
          }} />
          <ul>
            {paletteItems.map(([menu, label, keys], index) => <li key={`${menu}-${label}`}><button type="button" className={index === paletteIndex ? "is-on" : ""} onClick={() => { setPalette(false); paletteItems[index][3](); }}><span><em>{menu}</em>{label}</span>{keys ? <kbd>{keys}</kbd> : null}</button></li>)}
          </ul>
        </div>
        </div>
      ) : null}
      {dialog ? (
        <div className="palette-backdrop" onClick={() => { if (condaProgress) return; condaRef.current += 1; setCondaProgress(""); setCondaError(""); setCondaRemoveId(""); setSettingsBox(null); setFolderBrowse(null); setDialog(""); }}>
        <div className={`studio-dialog${dialog === "settings" && settingsBox ? " is-anchored" : ""}`} role="dialog" aria-label={dialog} style={dialog === "settings" && settingsBox ? settingsBox : undefined} onClick={(event) => event.stopPropagation()}>
          {dialog === "disk" ? (
            <form onSubmit={(event) => { event.preventDefault(); openDiskProject(diskPath); }}>
              <h2>{lang === "zh" || lang === "zh-Hant" ? "打开文件夹" : "Open Folder"}</h2>
              <p className="conda-note">{lang === "zh" || lang === "zh-Hant" ? "选择这台电脑上的项目文件夹。保存会写回磁盘。" : "Choose a project folder on this computer. Save writes the files back to disk."}</p>
              <label>{lang === "zh" || lang === "zh-Hant" ? "路径" : "Path"}<input aria-label="Folder path" value={diskPath} placeholder="/Users/chuan/project" onChange={(event) => setDiskPath(event.target.value)} /></label>
              {renderFolderBrowse("open")}
              <div className="dialog-actions">
                <button type="button" onClick={browseLocalProject} disabled={pickingFolder}>{pickingFolder ? (lang === "zh" || lang === "zh-Hant" ? "选择中" : "Choosing") : (lang === "zh" || lang === "zh-Hant" ? "浏览" : "Browse")}</button>
                <button type="button" onClick={() => setDialog("")} disabled={pickingFolder}>{lang === "zh" || lang === "zh-Hant" ? "取消" : "Cancel"}</button>
                <button type="submit" disabled={pickingFolder || !diskPath.trim()}>{lang === "zh" || lang === "zh-Hant" ? "打开" : "Open"}</button>
              </div>
            </form>
          ) : null}
          {dialog === "project" ? (
            <form onSubmit={confirmProjectDialog}>
              <h2>{lang === "zh" || lang === "zh-Hant" ? "新建项目" : "New Project"}</h2>
              <label>{lang === "zh" || lang === "zh-Hant" ? "名称" : "Name"}<input aria-label="Project name" value={projectForm.name} onChange={(event) => setProjectForm((form) => ({ ...form, name: event.target.value }))} /></label>
              <label>{lang === "zh" || lang === "zh-Hant" ? "文件夹" : "Folder"}<input aria-label="Project path" value={projectForm.path} placeholder="my-skill" onChange={(event) => setProjectForm((form) => ({ ...form, path: event.target.value }))} /></label>
              <label>{lang === "zh" || lang === "zh-Hant" ? "保存位置" : "Save to"}
                <span className="path-pick">
                  <input aria-label={lang === "zh" || lang === "zh-Hant" ? "保存位置" : "Save location"} value={projectForm.location} placeholder="/Users/chuan/projects" onChange={(event) => setProjectForm((form) => ({ ...form, location: event.target.value }))} />
                  <button type="button" onClick={pickProjectLocation} disabled={pickingFolder}>{pickingFolder ? (lang === "zh" || lang === "zh-Hant" ? "选择中" : "Choosing") : (lang === "zh" || lang === "zh-Hant" ? "浏览" : "Browse")}</button>
                </span>
              </label>
              {renderFolderBrowse("save")}
              <p>{projectDestination(projectForm.location, projectForm.path.trim() || projectForm.name.trim() || "skill")
                ? (lang === "zh" || lang === "zh-Hant" ? `将创建 ${projectDestination(projectForm.location, projectForm.path.trim() || projectForm.name.trim() || "skill")}` : `Creates ${projectDestination(projectForm.location, projectForm.path.trim() || projectForm.name.trim() || "skill")}`)
                : (lang === "zh" || lang === "zh-Hant" ? "留空则只保存在当前工作室。" : "Leave empty to keep the project in this studio.")}</p>
              <label>{lang === "zh" || lang === "zh-Hant" ? "模板" : "Template"}<select aria-label="Template" value={projectForm.template} onChange={(event) => setProjectForm((form) => ({ ...form, template: event.target.value }))}><option value="blank">Blank</option><option value="skill">Skill</option><option value="multi">Multi skill</option></select></label>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>{lang === "zh" || lang === "zh-Hant" ? "取消" : "Cancel"}</button><button type="submit" disabled={pickingFolder}>{lang === "zh" || lang === "zh-Hant" ? "创建" : "Create"}</button></div>
            </form>
          ) : null}
          {dialog === "github" ? (
            <form onSubmit={(event) => { event.preventDefault(); setRepoInput(gitForm.repo.trim()); setDialog(""); setWelcome(false); connectGithub(event, gitForm.branch.trim() || "main"); rememberRecent(gitForm.repo.trim()); }}>
              <h2>Load from GitHub</h2>
              <label>Repository<input aria-label="Repository" value={gitForm.repo} placeholder="owner/repo" onChange={(event) => setGitForm((form) => ({ ...form, repo: event.target.value }))} /></label>
              <label>Branch<input aria-label="Branch" value={gitForm.branch} onChange={(event) => setGitForm((form) => ({ ...form, branch: event.target.value }))} /></label>
              <label>Path<input aria-label="Repository path" value={gitForm.path} placeholder="skills/my-skill" onChange={(event) => setGitForm((form) => ({ ...form, path: event.target.value }))} /></label>
              <label>Token<input aria-label="GitHub token, this page only" type="password" autoComplete="off" spellCheck="false" value={token} placeholder="Optional, this page only" onChange={(event) => setToken(event.target.value)} /></label>
              <p className="conda-note">The token stays on this page and is not saved.</p>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>Cancel</button><button type="submit">Clone</button></div>
            </form>
          ) : null}
          {dialog === "conda" ? (
            <form className="conda-form" onSubmit={async (event) => {
              event.preventDefault();
              const name = condaName.trim();
              if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name)) {
                setCondaError("Start with a letter. Use letters, numbers, _ or -.");
                return;
              }
              if (pythons.some((item) => item.name === name)) {
                setCondaError(`${name} already exists.`);
                return;
              }
              setCondaError("");
              setCondaProgress(`Creating ${name} with Python ${condaVersion}`);
              const hostResult = await hostCall("/api/conda", { name, version: condaVersion, packages: condaPackages });
              setCondaProgress("");
              if (hostResult.ok) {
                const listed = await hostCall("/api/conda", { action: "list" });
                const id = `conda-${name}`;
                if (listed.ok && listed.envs?.length) {
                  setCondaBin(listed.conda || condaBin);
                  setPythons((list) => [...listed.envs, ...list.filter((item) => item.kind !== "conda")]);
                } else {
                  setPythons((list) => [...list, { id, name, kind: "conda", version: condaVersion, where: `conda/envs/${name}`, packages: [...condaPackages] }]);
                }
                setPythonId(id);
                setCondaName("");
                setCondaProgress("");
                setDialog("");
                setStatus(hostResult.message || `Created conda environment ${name}`);
                return;
              }
              if (!hostResult.missing && hostResult.message !== "The local IDE host is not running.") {
                setCondaError(hostResult.message || "conda create failed");
                return;
              }
              const token = ++condaRef.current;
              setCondaError(`${hostResult.message} Recording it for this studio.`);
              const steps = [
                "Collecting package metadata",
                "Solving environment",
                `Preparing Python ${condaVersion}`,
                condaPackages.length ? `Linking ${condaPackages.join(", ")}` : "No extra packages",
                `Verifying ${name}`,
              ];
              for (const step of steps) {
                if (condaRef.current !== token) return;
                setCondaProgress(step);
                await sleep(160);
              }
              if (condaRef.current !== token) return;
              const id = `conda-${name}`;
              setPythons((list) => [...list, { id, name, kind: "conda", version: condaVersion, where: `conda/envs/${name}`, packages: [...condaPackages] }]);
              setPythonId(id);
              setCondaName("");
              setCondaPackages(["pyyaml"]);
              setCondaProgress("");
              setDialog("");
              setStatus(`Conda environment ${name} is using Python ${condaVersion}`);
            }}>
              <h2>Add Conda Environment</h2>
              <p className="conda-note">The new environment is used by the status bar and terminal in this studio.</p>
              <label>Name<input aria-label="Environment name" placeholder="lab" value={condaName} onChange={(event) => { setCondaName(event.target.value); setCondaError(""); }} /></label>
              <div className="field">
                <span>Python</span>
                <div className="py-choices" role="radiogroup" aria-label="Python version">
                  {CONDA_VERSIONS.map((item) => (
                    <button type="button" key={item} role="radio" aria-checked={condaVersion === item} className={condaVersion === item ? "is-on" : ""} onClick={() => setCondaVersion(item)}>{item}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span>Packages</span>
                <div className="pkg-choices">
                  {CONDA_PACKAGES.map((item) => (
                    <button type="button" key={item} aria-pressed={condaPackages.includes(item)} className={condaPackages.includes(item) ? "is-on" : ""} onClick={() => setCondaPackages((list) => list.includes(item) ? list.filter((name) => name !== item) : [...list, item])}>{item}</button>
                  ))}
                </div>
              </div>
              {pythons.some((item) => item.kind === "conda") ? (
                <div className="field conda-installed">
                  <span>Installed</span>
                  <ul className="conda-list">
                    {pythons.filter((item) => item.kind === "conda").map((item) => (
                      <li key={item.id}>
                        <button type="button" className={item.id === pythonId ? "conda-env is-on" : "conda-env"} title={item.where || item.name} onClick={() => { setPythonId(item.id); setCondaRemoveId(""); setCondaError(""); setStatus(`Using ${item.name}`); }}>
                          <strong>{item.name}</strong>
                          <span>Python {item.version}</span>
                        </button>
                        {item.name === "base" ? null : (
                          <button type="button" className={condaRemoveId === item.id ? "conda-remove is-confirm" : "conda-remove"} aria-label={condaRemoveId === item.id ? `Delete ${item.name} from conda` : `Remove ${item.name}`} onClick={async () => {
                            if (condaRemoveId !== item.id) {
                              setCondaRemoveId(item.id);
                              setCondaError(`${item.name} will be deleted from conda. Click Delete to confirm.`);
                              return;
                            }
                            setCondaRemoveId("");
                            setCondaError("");
                            setCondaProgress(`Removing ${item.name}`);
                            const removed = item.python ? await hostCall("/api/conda", { action: "remove", name: item.name }) : { ok: true, message: `Removed ${item.name} from this studio.` };
                            setCondaProgress("");
                            if (!removed.ok) {
                              setCondaError(removed.message || `Could not remove ${item.name}`);
                              return;
                            }
                            if (item.python) {
                              const listed = await hostCall("/api/conda", { action: "list" });
                              if (listed.ok && listed.envs) setPythons((list) => [...listed.envs, ...list.filter((entry) => entry.kind !== "conda")]);
                            } else {
                              setPythons((list) => list.filter((entry) => entry.id !== item.id));
                            }
                            setPythonId((current) => (current === item.id ? "conda-base" : current));
                            setStatus(removed.message || `Removed ${item.name}`);
                          }}>{condaRemoveId === item.id ? "Delete" : "Remove"}</button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {condaProgress ? <p className="conda-log" role="status">{condaProgress}</p> : null}
              {condaError ? <p className="conda-error" role="alert">{condaError}</p> : null}
              <div className="dialog-actions">
                <button type="button" onClick={() => { condaRef.current += 1; setCondaProgress(""); setCondaError(""); setDialog(""); }}>Cancel</button>
                <button type="submit" disabled={Boolean(condaProgress) || !condaName.trim()}>Create</button>
              </div>
            </form>
          ) : null}
          {dialog === "envs" ? (
            <div>
              <h2>Python Environments</h2>
              <p className="conda-note">The status bar and terminal use the selected interpreter.</p>
              <ul className="conda-list">
                {pythons.map((item) => (
                  <li key={item.id}>
                    <button type="button" className={item.id === pythonId ? "conda-env is-on" : "conda-env"} onClick={() => { setPythonId(item.id); setDialog(""); setStatus(`Using ${item.name}`); }}>
                      <strong>{item.name}</strong>
                      <span>{item.kind} · Python {item.version}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>Close</button></div>
            </div>
          ) : null}
          {dialog === "settings" ? (
            <div>
              <h2>{t.settings}</h2>
              <ul className="shortcut-list settings-list">
                <li>
                  <span>{t.theme}</span>
                  <select className="lang-select" aria-label={t.theme} value={theme} onChange={(event) => setTheme(event.target.value === "white" ? "white" : "dark")}>
                    <option value="dark">{t.themeDark}</option>
                    <option value="white">{t.themeWhite}</option>
                  </select>
                </li>
                <li><span>{t.uiFont}</span><strong>Inter 13px</strong></li>
                <li><span>{t.codeFont}</span><strong>JetBrains Mono 13px</strong></li>
                <li>
                  <span>{t.language}</span>
                  <select className="lang-select" aria-label={t.language} value={lang} onChange={(event) => { const id = event.target.value; setLang(id); setStatus((LANG_UI[id] || LANG_UI.en).langChanged); }}>
                    {LANGUAGES.map((item) => <option key={item.id} value={item.id}>{item.native}</option>)}
                  </select>
                </li>
              </ul>
              <label>{t.zoom}<input aria-label={t.zoom} type="range" min="0.7" max="1.6" step="0.1" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
              <div className="audit-log">
                <h3>{lang === "zh" || lang === "zh-Hant" ? "审计日志" : "Audit log"}</h3>
                {auditRows.length ? (
                  <ul className="shortcut-list settings-list">
                    {auditRows.map((item) => (
                      <li key={item.id}>
                        <span>{item.createdAt} {auditLabel(item.event)}</span>
                        <strong>{item.detail}</strong>
                      </li>
                    ))}
                  </ul>
                ) : <p>{studioLimits().audit
                  ? (lang === "zh" || lang === "zh-Hant" ? "还没有审计记录。" : "No audit records yet.")
                  : (lang === "zh" || lang === "zh-Hant" ? "这个账号没有审计记录。Max 会记下保存、调试、打开、重命名、终端命令和 Skill 运行。" : "No records on this account. Max stores saves, debug, opens, renames, terminal commands, and Skill runs.")}</p>}
              </div>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>{t.close}</button></div>
            </div>
          ) : null}
          {dialog === "shortcuts" ? (
            <div>
              <h2>Keyboard Shortcuts</h2>
              <ul className="shortcut-list">{[["⌘↓", "Open"], ["⌘N", "New File"], ["⇧⌘N", "New Folder"], ["F2", "Rename"], ["⌘D", "Duplicate"], ["⌫", "Delete"], ["⇧⌘`", "Open in Terminal"], ["⇧⌘C", "Copy Path"], ["⌥⌘C", "Copy Relative Path"], ["⌥⌘.", "Copy Name"], ["⌥⇧⌘C", "Copy Contents"], ["⌥⌘F", "Find in Folder"], ["⌥⌘[", "Collapse All"], ["⌥⌘D", "Add data source"], ["⌥⌘K", "Add as context"], ["⌘⇧1", "Files"], ["⌘⇧2", "Search"], ["⌘⇧3", "Source Control"], ["⌘⇧4", "Extensions"], ["⌘⇧5", "GitHub"], ["⌘,", "Settings"], ["⌥⌘P", "Python Environments"], ["⌥⌘/", "Keyboard Shortcuts"], ["⌥⇧⌘N", "New Project"], ["⌘O", "Open Project"], ["⌘S", "Save"], ["⌘⇧S", "Save All"], ["⌘Z", "Undo"], ["⌘⇧Z", "Redo"], ["⌘F", "Find"], ["⌘⇧F", "Find in Files"], ["⌘⇧P", "Command Palette"], ["⌘⇧E", "Toggle Explorer"], ["Ctrl+`", "Toggle Terminal"], ["⌃⇧`", "New Terminal"], ["⌃⇧L", "Terminal List"], ["⌘\\", "Split Terminal"], ["⌘K", "Clear Terminal"], ["⌘A", "Select Terminal"], ["⌘⇧⌫", "Kill Terminal"], ["⌘⇧J", "Collapse Panel"], ["⌘Enter", "Run Skill"], ["⌘.", "Stop"], ["⌘B", "Toggle Sidebar"], ["⌘+", "Zoom in"], ["⌘-", "Zoom out"], ["⌘W", "Close Tab"]].map(([keys, label]) => <li key={`${keys}-${label}`}><kbd>{keys}</kbd>{label}</li>)}</ul>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>Close</button></div>
            </div>
          ) : null}
          {dialog === "docs" ? (
            <div>
              <h2>Documentation</h2>
              <p>Use Search to create or open a project, write a description, and press Run. Logs and the execution summary update while the skill runs.</p>
              <div className="dialog-actions"><button type="button" onClick={() => { window.open("https://docs.github.com/en/get-started", "_blank", "noopener"); }}>Open in browser</button><button type="button" onClick={() => setDialog("")}>Close</button></div>
            </div>
          ) : null}
          {dialog === "notes" ? (
            <div>
              <h2>Release Notes</h2>
              <p>Commands live in Search, with shortcuts. The editor uses Inter and JetBrains Mono.</p>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>Close</button></div>
            </div>
          ) : null}
          {dialog === "issue" ? (
            <form onSubmit={(event) => { event.preventDefault(); setDialog(""); setStatus("Issue recorded locally"); }}>
              <h2>Report Issue</h2>
              <label>What happened<textarea aria-label="Issue" /></label>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>Cancel</button><button type="submit">Send</button></div>
            </form>
          ) : null}
          {dialog === "about" ? (
            <div>
              <h2>About Skill Studio</h2>
              <ul className="shortcut-list settings-list">
                <li><span>Version</span><strong>1.3.0</strong></li>
                <li><span>Python</span><strong>{pythons.find((item) => item.id === pythonId)?.version || "3.11.5"}</strong></li>
              </ul>
              <div className="dialog-actions"><button type="button" onClick={() => setDialog("")}>Close</button></div>
            </div>
          ) : null}
        </div>
        </div>
      ) : null}
      {helpOpen ? (
        <div className="shortcut-overlay" role="dialog" aria-label="Shortcuts">
          <ul>
            {SHORTCUTS.map(([keys, label]) => (
              <li key={keys}><kbd>{keys}</kbd> {label}</li>
            ))}
          </ul>
          <button type="button" onClick={() => setHelpOpen(false)}>Close</button>
        </div>
      ) : null}
    </div>
  );
}

function FlowGlyph({ id }) {
  if (id === "start") return <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 3.2v9.6l8-4.8z" /></svg>;
  if (id === "extract") return <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M3 4h10M5 8h6M7 12h2" /></svg>;
  if (id === "transform") return <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4 3h6l2 2v8H4z" /></svg>;
  if (id === "summarize") return <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 11.5h2.2V6H3zm3.6 0h2.2V3.5H6.6zm3.6 0H13V7h-2.8z" /></svg>;
  if (id === "validate") return <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.6" d="M3.6 8.2 6.4 11 12.4 4.8" /></svg>;
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4 2.4h6l2 2v9.2H4z" /></svg>;
}

function yamlField(text, key) {
  const match = String(text || "").match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
  return match ? match[1].replace(/^["']|["']$/g, "").trim() : "";
}

function skillBundle(files, active) {
  const paths = Object.keys(files || {});
  const markers = paths.filter((path) => /(?:skill\.yaml|SKILL\.md)$/i.test(path));
  const skillFile = markers.sort((a, b) => {
    const near = (path) => (active && (active === path || active.startsWith(`${path.slice(0, path.lastIndexOf("/"))}/`)) ? path.length : 0);
    return near(b) - near(a);
  })[0];
  const root = skillFile ? skillFile.slice(0, skillFile.lastIndexOf("/")) : "";
  const owned = paths.filter((path) => !root || path === root || path.startsWith(`${root}/`));
  const yaml = files[owned.find((path) => path.endsWith("skill.yaml"))] || "";
  const md = files[owned.find((path) => path.endsWith("SKILL.md"))] || "";
  const description = yamlField(yaml, "description") || yamlField(md, "description") || (md.match(/^#\s+(.+)$/m) || [])[1] || "No description yet";
  const blob = `${yaml}\n${md}\n${description}`.toLowerCase();
  let kind = "code";
  if (/select |sql|数据库|postgres|mysql/.test(blob)) kind = "database";
  else if (/chart|图表|饼图|柱状/.test(blob)) kind = "chart";
  else if (/api|endpoint|请求/.test(blob)) kind = "api";
  else if (/csv|表格|table/.test(blob)) kind = "table";
  else if (/文本|hello|大小写/.test(blob)) kind = "text";
  else if (/output\/|生成文件|report\.md/.test(blob)) kind = "files";
  const req = files[owned.find((path) => path.endsWith("requirements.txt"))] || files["requirements.txt"] || "";
  return {
    name: yamlField(yaml, "name") || yamlField(md, "name") || root.split("/").pop() || "my-skill",
    description,
    version: yamlField(yaml, "version") || "0.1.0",
    entry: yamlField(yaml, "entry") || yamlField(yaml, "entry_point") || owned.find((path) => path.endsWith("main.py")) || "scripts/main.py",
    kind,
    owned,
    root,
    deps: String(req).split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")),
    triggers: [/cron|schedule|定时/.test(blob) ? "Schedule" : null, "Manual", "⌘Enter"].filter(Boolean),
  };
}

function SkillPreview({ files, active, onOpen, onTest, copy = UI_COPY.zh }) {
  const bundle = skillBundle(files, active);
  const [openStep, setOpenStep] = useState(0);
  const [lane, setLane] = useState("success");
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);
  const steps = [
    { title: "Read input", input: "Description and context", process: "Parse the request", output: "Structured input" },
    { title: "Process", input: "Structured input", process: bundle.kind, output: "Result" },
    { title: "Write output", input: "Result", process: "Write skill files", output: bundle.entry },
  ];
  if (!bundle.owned.length) {
    return <div className="preview-panel"><div className="preview-card preview-empty"><strong>{copy.emptyPreview}</strong><span>{copy.emptyPreview}</span></div></div>;
  }
  return (
    <div className="preview-panel" aria-label="Preview">
      <section className="preview-card">
        <h3>{copy.overview}</h3>
        <p className="meta"><span>{copy.name}</span><b>{bundle.name}</b></p>
        <p className="meta"><span>{copy.desc}</span><b className="is-prose">{bundle.description}</b></p>
        <p className="meta"><span>{copy.version}</span><b className="is-path">{bundle.version}</b></p>
        <p className="meta"><span>{copy.entry}</span><b className="is-path">{bundle.entry}</b></p>
        <p className="meta"><span>{copy.deps}</span><b className="is-path">{bundle.deps.length ? bundle.deps.join(", ") : copy.none}</b></p>
        <p className="meta"><span>{copy.triggers}</span><b>{bundle.triggers.join(" · ")}</b></p>
      </section>
      <section className="preview-card">
        <h3>{copy.flow}</h3>
        <ol>
          {steps.map((step, index) => (
            <li key={step.title}>
              <button type="button" aria-expanded={openStep === index} onClick={() => setOpenStep(openStep === index ? -1 : index)}>{step.title}</button>
              {openStep === index ? <p className="step-detail">{step.input} → {step.process} → {step.output}</p> : null}
            </li>
          ))}
        </ol>
      </section>
      <section className="preview-card">
        <h3>{copy.expected}</h3>
        {test ? <pre className="expect-code">{test.actual}</pre> : <ExpectedView kind={bundle.kind} />}
      </section>
      <section className="preview-card">
        <div className="preview-tabs" role="tablist">
          <button type="button" aria-selected={lane === "success"} onClick={() => setLane("success")}>{copy.successPath}</button>
          <button type="button" aria-selected={lane === "error"} onClick={() => setLane("error")}>{copy.errorPath}</button>
        </div>
        {lane === "success" ? (
          <ol>
            <li>Read the input into a structured request</li>
            <li>Process it as {bundle.kind}</li>
            <li>Write <code className="is-path">{bundle.entry}</code>. The sample output is above.</li>
          </ol>
        ) : (
          <ul>
            <li>Empty input: stop while reading and do not write files</li>
            <li>Process failure: log ERROR and keep the original files</li>
            <li>Rollback: restore the files from before this run</li>
          </ul>
        )}
      </section>
      <section className="preview-card">
        <h3>{copy.files}</h3>
        <ul>
          {bundle.owned.map((path) => (
            <li key={path}><button type="button" className="file-link" onClick={() => onOpen(path)}>{path}</button></li>
          ))}
        </ul>
      </section>
      <button type="button" className="preview-test" disabled={testing || !onTest} onClick={async () => { setTesting(true); setTest(await onTest()); setTesting(false); }}>{testing ? "Running" : copy.testRun}</button>
      {test ? <section className="preview-card" data-ok={test.ok}><h3>Test result</h3><p>Expected: {test.expected}</p><pre className="expect-code">{test.actual}</pre><b>{test.ok ? "Passed" : "Failed"}</b></section> : null}
    </div>
  );
}

function ExpectedView({ kind }) {
  if (kind === "text") return <div className="expect-text"><p>Input: Hello World</p><p>Output: hello world</p><span>Change: lowercase</span></div>;
  if (kind === "table") return <div className="expect-tables"><table><tbody><tr><td>name</td><td>status</td></tr><tr><td>ada</td><td>new</td></tr></tbody></table><span>→</span><table><tbody><tr><td>name</td><td>status</td></tr><tr><td>ada</td><td className="is-changed">active</td></tr></tbody></table></div>;
  if (kind === "api") return <pre className="expect-code">{`// request\n{ "endpoint": "/users", "method": "GET" }\n// response\n{ "status": 200, "data": [] }`}</pre>;
  if (kind === "files") return <pre className="expect-code">{`files:\n├── output/report.md\n├── output/data.csv\n└── output/chart.png`}</pre>;
  if (kind === "chart") return <div className="expect-chart" aria-label="Chart preview"><i style={{ height: "40%" }} /><i style={{ height: "70%" }} /><i style={{ height: "55%" }} /></div>;
  if (kind === "database") return <pre className="expect-code">{`SELECT id, email, status FROM users;\n\nid | email        | status\n1  | a@studio.dev | active`}</pre>;
  return <pre className="expect-code">{`def run(payload=None):\n    return {"ok": True, "request": payload}`}</pre>;
}

function StudioChart({ files, onOpen }) {
  const [mode, setMode] = useState("flow");
  const [zoom, setZoom] = useState(1);
  const paths = Object.keys(files || {}).slice(0, 12);
  const exportSvg = () => {
    const rows = paths.map((path, index) => {
      const y = 16 + index * 28;
      const name = path.split("/").pop().replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[char]));
      return `<rect x="16" y="${y}" width="220" height="22" rx="6" fill="#161b22" stroke="rgba(255,255,255,0.1)"/><text x="24" y="${y + 15}" fill="#e6edf3" font-family="JetBrains Mono, monospace" font-size="12">${name}</text>`;
    }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 ${Math.max(48, paths.length * 28 + 16)}">${rows}</svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${mode}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="studio-chart">
      <div className="preview-tabs">
        {[["flow", "Flow"], ["tree", "Tree"], ["stats", "Stats"]].map(([id, label]) => (
          <button type="button" key={id} aria-selected={mode === id} onClick={() => setMode(id)}>{label}</button>
        ))}
        <button type="button" onClick={() => setZoom((value) => Math.min(1.8, Number((value + 0.2).toFixed(1))))}>Zoom in</button>
        <button type="button" onClick={() => setZoom(1)}>Fit</button>
        <button type="button" onClick={exportSvg}>Export</button>
      </div>
      <div className="chart-stage" style={{ transform: `scale(${zoom})` }}>
        {mode === "stats" ? (
          <div className="chart-stats" aria-label="Stats">
            {paths.slice(0, 8).map((path) => (
              <div className="chart-stat" key={path}>
                <em>{path.split("/").pop()}</em>
                <i><b style={{ width: `${42 + (path.length % 5) * 12}%` }} /></i>
              </div>
            ))}
          </div>
        ) : (
          <div className={mode === "tree" ? "chart-flow is-tree" : "chart-flow"} role="img" aria-label={mode}>
            {paths.map((path) => (
              <button type="button" key={path} className="chart-node" style={mode === "tree" ? { marginLeft: Math.min(3, path.split("/").length - 1) * 16 } : undefined} onClick={() => onOpen(path)}>{path.split("/").pop()}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TermIcon({ name }) {
  const common = { viewBox: "0 0 16 16", "aria-hidden": "true" };
  if (name === "plus") return <svg {...common}><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M8 3.2v9.6M3.2 8h9.6" /></svg>;
  if (name === "down") return <svg {...common}><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4 6.2 8 10l4-3.8" /></svg>;
  if (name === "up") return <svg {...common}><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4 9.8 8 6l4 3.8" /></svg>;
  if (name === "split") return <svg {...common}><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M3.2 3.2h4.2v9.6H3.2zM8.6 3.2h4.2v9.6H8.6z" /></svg>;
  if (name === "trash") return <svg {...common}><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M3.4 4.4h9.2M6.2 4.4V3.2h3.6v1.2M4.6 4.4l.6 8.4h5.6l.6-8.4" /></svg>;
  if (name === "more") return <svg {...common}><circle cx="3.5" cy="8" r="1" fill="currentColor" /><circle cx="8" cy="8" r="1" fill="currentColor" /><circle cx="12.5" cy="8" r="1" fill="currentColor" /></svg>;
  return <svg {...common}><path fill="none" stroke="currentColor" strokeWidth="1.4" d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" /></svg>;
}

function outlineItems(path, text) {
  return String(text || "").split("\n").flatMap((line, index) => {
    const head = line.match(/^(#{1,3})\s+(.+)/) || line.match(/^(?:def|class|function)\s+([A-Za-z_]\w*)/) || line.match(/^([A-Za-z_][\w-]*):(?:\s|$)/);
    if (!head) return [];
    return [{ line: index + 1, text: (head[2] || head[1]).trim() }];
  }).slice(0, 24);
}

function paintCode(line, key) {
  const chunks = [];
  const pattern = /(\b(?:const|let|var|import|from|await|async|return|function|if|else|new|class|def|for|while)\b|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#.*|\/\/.*)/g;
  let last = 0;
  let match;
  let index = 0;
  while ((match = pattern.exec(line)) && index < 40) {
    if (match.index > last) chunks.push(line.slice(last, match.index));
    const token = match[0];
    const kind = token.startsWith("\"") || token.startsWith("'") ? "str" : token.startsWith("#") || token.startsWith("//") ? "cmt" : "kw";
    chunks.push(<span key={`${key}-${index}`} className={`tok-${kind}`}>{token}</span>);
    index += 1;
    last = match.index + token.length;
  }
  if (last < line.length) chunks.push(line.slice(last));
  return chunks;
}

function AgentTrace({ prompt, events, review, copy = UI_COPY.en, openReview, busy, fileCount, terminals, onStop, onReview, onTerminal, onOpen, onAccept, onReject, onFocus, commandGate, commandPolicy, onPolicy, onSkip, onRun }) {
  const scrollRef = useRef(null);
  const [openCards, setOpenCards] = useState({});
  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [events, review?.files?.length, review?.status, busy]);
  const toggle = (id, fallback) => setOpenCards((current) => ({ ...current, [id]: !(current[id] ?? fallback) }));
  const files = review?.files || [];
  const confirm = reviewConfirmState(review?.status);
  const active = Boolean(prompt || events.length || files.length || commandGate || busy);
  return (
    <div className="agent-trace">
      <div className="agent-trace-scroll" ref={scrollRef}>
        {prompt ? <p className="trace-prompt">{prompt}</p> : null}
        {events.map((event) => {
          if (event.kind === "thought") return <p className="trace-thought" key={event.id}>Thought {event.seconds}s</p>;
          if (event.kind === "explore") return <button type="button" className="trace-explore" key={event.id} onClick={() => onOpen(event.path)}>Exploring {event.title}</button>;
          if (event.kind === "note") return <p className="trace-thought" key={event.id}>{event.text}</p>;
          const open = openCards[event.id] ?? Boolean(event.body);
          return (
            <article className={`trace-card${open ? " is-open" : ""}`} key={event.id}>
              <button type="button" aria-expanded={open} onClick={() => toggle(event.id, Boolean(event.body))}>
                <span className="trace-caret">{open ? "⌄" : "›"}</span>
                <span className="trace-mark">&gt;_</span>
                <span>{event.title}</span>
              </button>
              {open && event.body ? <pre>{String(event.body).split("\n").map((line, index) => <div key={`${event.id}-${index}`}>{paintCode(line, `${event.id}-${index}`)}</div>)}</pre> : null}
            </article>
          );
        })}
        {busy && events.length ? <p className="trace-status">{copy.running || "Running"} {events.length}</p> : null}
        {busy ? <p className="trace-status">{copy.thinking || "Thinking"}</p> : null}
        {files.map((file, fileIndex) => {
          const id = `file-${file.path}`;
          const open = openCards[id] ?? true;
          const live = review?.status === "streaming" && fileIndex === files.length - 1;
          const name = file.path.split("/").pop();
          return (
            <article className={`diff-card${open ? " is-open" : ""}${live ? " is-live" : ""}`} key={file.path}>
              <button type="button" aria-expanded={open} onClick={() => { toggle(id, true); onFocus(file); }}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M4 2.2h5.2L12 5v8.8H4z" /></svg>
                <span>{name}</span>
                <em className="is-add">+{file.adds}</em>
                {file.dels ? <em className="is-del">-{file.dels}</em> : null}
              </button>
              {open ? (
                <pre>
                  {file.rows.slice(0, 80).map((row, index) => (
                    <div className={`is-${row.kind}`} key={`${file.path}-${index}`}>{paintCode(row.text, `${file.path}-${index}`)}</div>
                  ))}
                </pre>
              ) : null}
            </article>
          );
        })}
        {!prompt && !events.length && !files.length ? <p className="trace-empty">{copy.traceEmpty || "Model edits appear here. Each batch waits for approval."}</p> : null}
        {review && review.status !== "pending" && review.status !== "streaming" ? <p className="trace-thought">{review.status === "applied" ? "Changes applied" : "Changes discarded"}</p> : null}
        {commandGate ? (
          <section className="command-gate" aria-label="Command approval">
            <pre>{String(commandGate.script).split("\n").map((line, index) => <div key={index}>{paintCode(line, `cmd-${index}`)}</div>)}</pre>
            <div className="command-gate-actions">
              <select aria-label="Command approval" value={commandPolicy} onChange={(event) => onPolicy(event.target.value)}>
                <option value="ask">Ask Every Time</option>
                <option value="allowlist">Use Allowlist</option>
                <option value="everything">Run Everything</option>
              </select>
              <button type="button" className="is-skip" onClick={onSkip}>Skip</button>
              <button type="button" className="is-run" onClick={onRun}>Run</button>
            </div>
            {commandGate.missing.length ? <p className="command-gate-note">Not in allowlist: {commandGate.missing.join(", ")}</p> : null}
          </section>
        ) : null}
      </div>
      {confirm.visible ? (
        <div className={`edit-confirm${openReview ? " is-open" : ""}`} aria-label={copy.confirmEdit || "Confirm this edit"}>
          <div className="edit-confirm-row">
            <span>{files.length ? files[files.length - 1].path : (copy.streamingEdit || "Showing the edit")}</span>
            <button type="button" onClick={onReject} disabled={!confirm.ready}>{copy.skip || "Skip"}</button>
            <button type="button" className="is-run" onClick={onAccept} disabled={!confirm.ready}>{copy.run || "Run"}</button>
          </div>
          <p>{confirm.ready ? (copy.confirmNote || "Run writes these edits. Skip leaves the files unchanged.") : (copy.streamingEdit || "Showing the edit. Confirm when it finishes")}</p>
        </div>
      ) : null}
      {active ? (
        <footer className="trace-bar">
          {terminals ? <button type="button" className="trace-term" onClick={onTerminal}>› {terminals} background terminal</button> : null}
          <div className="trace-dock-row">
            <button type="button" className="trace-files" onClick={onReview}>› {fileCount} Files</button>
            <button type="button" onClick={onStop} disabled={!busy && !commandGate}>Stop</button>
            <button type="button" className="trace-review" onClick={onReview}>Review</button>
          </div>
        </footer>
      ) : null}
    </div>
  );
}

function ProcessBoard({ status, busy, everRan, lastRunAt = "", duration = "", runs = 0, okCount = 0, outputChange = 0, runOutput = null, fileName = "main.py", log, logRef, logMark, lanes = [], onClear, onOpen, copy = UI_COPY.zh }) {
  const [badgeFilter, setBadgeFilter] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [openDiffs, setOpenDiffs] = useState({});
  const shown = badgeFilter ? log.filter((item) => logBadge(item) === badgeFilter) : log;
  const label = status === "pending" ? "Pending" : status === "error" ? "Error" : status === "analyzing" ? "Analyzing" : status === "generating" || status === "writing" ? "Generating" : status === "modifying" || busy ? "Modifying" : everRan ? "Success" : "Up to date";
  const statusText = label === "Error" ? copy.error : label === "Success" ? copy.success : label === "Pending" ? (copy.waiting || "Waiting for approval") : label === "Up to date" ? copy.upToDate : copy.modifying;
  const statusClass = label === "Error" ? "sum-bad" : label === "Up to date" || label === "Success" ? "sum-ok" : "sum-mod";
  const rateText = runs ? `${((okCount / runs) * 100).toFixed(1)}%` : "—";
  useEffect(() => {
    if (logRef?.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log, lanes, logRef]);
  return (
    <div className="process-board" data-process={status}>
      <section className="exec-card" aria-label="Execution summary">
        <h3>{copy.summary}</h3>
        <p className="run-status">
          <b>{label === "Success" ? (copy.completed || "Completed") : label === "Error" ? (copy.failed || "Failed") : label === "Pending" ? (copy.pending || "Pending") : label === "Up to date" ? (copy.idle || "Idle") : (copy.running || "Running")}</b>
          <em className={statusClass}>{label === "Success" ? "✓ Success" : label === "Error" ? statusText : label === "Up to date" ? "" : statusText}</em>
          <span>{duration || "—"}</span>
          <span>{runs ? `${rateText} · ${runs}` : (everRan ? lastRunAt : (copy.noRuns || "No runs yet"))}</span>
          {outputChange ? <span>{outputChange} lines</span> : null}
        </p>
        {lanes.length ? (
          <div className="lane-board" aria-label="Parallel tasks">
            {lanes.map((lane) => (
              <div className={`lane${lane.ok === false ? " is-fail" : ""}`} key={lane.id}>
                <span>{lane.label}</span>
                <span className="lane-track"><i style={{ width: `${lane.total ? Math.round((lane.done / lane.total) * 100) : 0}%` }} /></span>
                <em>{lane.done}/{lane.total}</em>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      {runOutput ? (
        <section className={`run-result${runOutput.ok ? "" : " is-fail"}`} aria-label="Script output">
          <h3>{runOutput.ok ? "Output" : "Error"} · {runOutput.path.split("/").pop()}</h3>
          <pre>{runOutput.text}</pre>
        </section>
      ) : null}
      <section className="log-card">
        <header>
          <span>{copy.logs}</span>
          <span className="log-tools">
            <button type="button" aria-label="Filter logs" aria-expanded={filterOpen} onClick={() => setFilterOpen((open) => !open)}><svg viewBox="0 0 16 16"><path fill="currentColor" d="M2 3h12l-4.4 5.2v4.2L6.4 14V8.2z" /></svg></button>
            {filterOpen ? <div className="log-filter" role="menu">{["", "INFO", "READ", "WRITE", "DIFF", "DB", "STATUS", "ERROR"].map((item) => <button type="button" key={item || "all"} onClick={() => { setBadgeFilter(item); setFilterOpen(false); }}>{item || "All"}</button>)}</div> : null}
            <button type="button" aria-label="Clear logs" onClick={onClear}><svg viewBox="0 0 16 16"><path fill="currentColor" d="M5 2.5h6l.4 1.2H14v1.3H2V3.7h2.6zM4 6h8l-.6 7.2H4.6z" /></svg></button>
          </span>
        </header>
        {shown.length ? (
        <ol className="run-log" ref={logRef} aria-label="Logs" aria-live="polite">
          {shown.map((item) => {
            const badge = logBadge(item);
            return (
              <li key={item.id} data-path={item.path || ""} data-badge={badge} className={`log-${logTone(item)}${logMark && item.path === logMark ? " is-marked" : ""}`}>
                <button type="button" className="log-jump" onClick={() => { if (badge === "DIFF" && item.detail) setOpenDiffs((current) => ({ ...current, [item.id]: !current[item.id] })); else if (item.path) onOpen?.(item.path, item.line); }}>
                  <span className={`log-badge is-${badge.toLowerCase()}`}>{badge}</span>
                  <time>{item.at || "--:--:--"}</time>
                  <span>{item.text}</span>
                </button>
                {item.detail && openDiffs[item.id] ? <pre className="diff-fold">{item.detail}</pre> : null}
              </li>
            );
          })}
        </ol>
        ) : <div className="log-empty-card"><svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" strokeWidth="1.3" d="M4 2.2h5.2L12 5v8.8H4z" /></svg><strong>{copy.noLogs}</strong><span>{copy.noLogsHint}</span></div>}
      </section>
    </div>
  );
}

function PreviewList({ title, items, ordered = false }) {
  const List = ordered ? "ol" : "ul";
  return (
    <section className="preview-block">
      <h3>{title}</h3>
      {items && items.length ? (
        <List>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </List>
      ) : (
        <p className="muted">None</p>
      )}
    </section>
  );
}
