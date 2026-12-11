// Batch 1: material permission, reminders, usage and recovery.
import type {Catalog} from './core';
export const CAT:Catalog={
 "本任务用途": [
  "Purpose for this task",
  "このタスクでの用途"
 ],
 "仅限已确认用途的分析、生成和引用，按所选版本处理。": [
  "Use the selected version only for analysis, generation and quotation for the confirmed purpose.",
  "選んだ版を、確認した用途での分析・生成・引用に限って処理します。"
 ],
 "按真实来源选择资料，并确认许可依据与本任务用途；公开可见不等于获准交给 AI。": [
  "Choose materials according to their actual source and confirm the permission basis and task purpose; public visibility does not grant permission to give them to AI.",
  "実際の出所に沿って資料を選び、許諾の根拠とこのタスクでの用途を確認してください。公開されていても、AI に渡す許可があるとは限りません。"
 ],
 "提醒只送到站内收件箱；保存设置不代表已经送达。": [
  "Reminders go only to the in-site inbox. Saving settings does not mean a notice has been delivered.",
  "通知はサイト内の受信箱にだけ届きます。設定の保存は、通知が届いたことを意味しません。"
 ],
 "分身已建立，后续设置尚未确认。补完只处理这位分身的提醒，不会重复建立。": [
  "The self is created, but its reminder setup is not confirmed yet. Completing setup checks only this self’s reminder and will not create another self.",
  "分身は作成済みですが、その後の設定はまだ確認できていません。設定の完了では、この分身の通知だけを確認し、分身を重複して作成しません。"
 ],
 "创建结果尚未确认。输入与操作编号已保留，请先核对结果，不要重复建立。": [
  "The creation result is not confirmed yet. Your input and operation ID are saved. Check the result before creating anything again.",
  "作成結果はまだ確認できていません。入力内容と操作番号は保存されています。重複して作成せず、先に結果を確認してください。"
 ],
 "正在核对提醒…": [
  "Checking reminder…",
  "通知を確認中…"
 ],
 "正在处理…": [
  "Processing…",
  "処理中…"
 ],
 "核对并补完提醒": [
  "Check and complete reminder setup",
  "通知を確認して設定を完了"
 ],
 "核对创建结果": [
  "Check creation result",
  "作成結果を確認"
 ],
 "打开已建立的分身": [
  "Open the created self",
  "作成済みの分身を開く"
 ],
 "时间已保存，提醒仍暂停。": [
  "Time saved. The reminder is still paused.",
  "時刻を保存しました。通知は引き続き一時停止中です。"
 ],
 "每日提醒已关闭，已有记录保留。": [
  "Daily reminder turned off. Existing records are kept.",
  "毎日の通知をオフにしました。これまでの記録は残っています。"
 ],
 "每日提醒已暂停，暂停期间不会新增站内通知。": [
  "Daily reminder paused. No new in-site notices will be created while paused.",
  "毎日の通知を一時停止しました。停止中は新しいサイト内通知を作成しません。"
 ],
 "每日提醒已恢复，从现在起按规则提醒，不补发暂停期间的提醒。": [
  "Daily reminder resumed. The schedule starts from now; reminders missed while paused will not be sent.",
  "毎日の通知を再開しました。今からルールに沿って通知し、停止中の通知は後から送りません。"
 ],
 "已读取当前提醒状态，请核对后再操作。": [
  "Current reminder state loaded. Check it before making another change.",
  "現在の通知の状態を読み込みました。確認してから次の操作をしてください。"
 ],
 "每天到点在站内提醒你：分身今天的一步。保存设置不代表已经送达；可在站内收件箱查看通知。电脑关着时错过的提醒，最多补发最近的一次。": [
  "At the set time each day, an in-site reminder shows this self’s step for today. Saving settings does not mean a notice has been delivered; check the in-site inbox for notices. If your computer was off, only the most recent missed reminder may be sent later.",
  "毎日決めた時刻に、分身の今日のステップをサイト内でお知らせします。設定の保存は通知が届いたことを意味しません。通知はサイト内の受信箱で確認できます。パソコンが切れていて逃した通知は、最新の1回だけ後から届くことがあります。"
 ],
 "每天 {time}（{tz}）": [
  "Every day at {time} ({tz})",
  "毎日 {time}（{tz}）"
 ],
 "已新增 {n} 条站内通知": [
  "{n} in-site notices created",
  "サイト内通知を {n} 件作成済み"
 ],
 "分身已暂停：即使提醒设置仍开启，暂停期间也不会新增站内通知。": [
  "This self is paused. Even if reminders are enabled, no new in-site notices will be created while it is paused.",
  "分身は一時停止中です。通知設定がオンのままでも、停止中は新しいサイト内通知を作成しません。"
 ],
 "下次计划提醒：{when}": [
  "Next scheduled reminder: {when}",
  "次回の通知予定：{when}"
 ],
 "提醒已暂停，时间和时区仍保留；恢复后从现在起安排，不补发暂停期间的提醒。": [
  "The reminder is paused; its time and time zone are kept. Resuming schedules from now and does not send reminders missed while paused.",
  "通知は一時停止中で、時刻とタイムゾーンは保存されています。再開時点から予定を組み、停止中の通知は後から送りません。"
 ],
 "保存时间": [
  "Save time",
  "時刻を保存"
 ],
 "暂停提醒": [
  "Pause reminder",
  "通知を一時停止"
 ],
 "上次修改尚未核对，请先读取当前状态；不会自动重发。": [
  "The last change is not confirmed yet. Load the current state first; it will not be sent again automatically.",
  "前回の変更はまだ確認できていません。先に現在の状態を読み込んでください。自動では再送しません。"
 ],
 "核对提醒状态": [
  "Check reminder state",
  "通知の状態を確認"
 ],
 "再次核对原回执": [
  "Check the original receipt again",
  "元の処理結果をもう一度確認"
 ],
 "尚未找到保存回执，请回原入口确认，不要新建另一份。": [
  "No saved receipt has been found yet. Confirm at the original entry point; do not create another copy.",
  "保存済みの受領記録はまだ見つかりません。元の画面で確認し、別のものを新規作成しないでください。"
 ],
 "有许可协议": [
  "Covered by a license agreement",
  "ライセンス契約あり"
 ],
 "已获作者或权利人授权": [
  "Authorized by the author or rights holder",
  "著作者または権利者から許諾済み"
 ],
 "公开来源": [
  "Public source",
  "公開されている資料"
 ],
 "使用权尚不确定": [
  "Usage rights not yet confirmed",
  "利用権限が未確認"
 ],
 "来源声明与资料库记录不一致，请按真实来源重新确认。": [
  "The declared source does not match the library record. Confirm it again using the actual source.",
  "出所の申告がライブラリーの記録と一致しません。実際の出所に沿って確認し直してください。"
 ],
 "本人创作，有权供本任务处理。": [
  "I created this and have the right to let it be processed for this task.",
  "自分で作成したもので、このタスクで処理させる権限があります。"
 ],
 "资料来源声明": [
  "Material source declaration",
  "資料の出所の申告"
 ],
 "请按真实来源声明。非本人资料须先确认许可允许上传、解析和 AI 处理；公开可见不等于获准使用。采用时还需确认本任务用途。": [
  "Declare the actual source. For materials you did not create, first confirm that permission covers uploading, parsing and AI processing; public visibility does not grant usage rights. Confirm the task purpose before adopting them.",
  "実際の出所を申告してください。自作でない資料は、アップロード・解析・AI 処理が許諾されていることを先に確認してください。公開されていても利用できるとは限りません。採用時には、このタスクでの用途も確認します。"
 ],
 "暂时没有其他资料。": [
  "No other materials right now.",
  "ほかの資料はまだありません。"
 ],
 "确认用途并采用": [
  "Confirm purpose and use",
  "用途を確認して採用"
 ],
 "本任务使用范围": [
  "Permitted use for this task",
  "このタスクでの利用範囲"
 ],
 "范围仅限当前任务内的分析、生成和引用；不授予公开、转售或训练模型的许可。": [
  "Limited to analysis, generation and quotation within this task; this does not grant permission to publish, resell or train models.",
  "このタスク内での分析・生成・引用に限ります。公開・再販売・モデルの学習を許諾するものではありません。"
 ],
 "例如：分析讲义并整理本次学习提纲": [
  "For example: analyze lecture notes and organize an outline for this study session",
  "例：講義資料を分析し、今回の学習の要点をまとめる"
 ],
 "许可依据与限制": [
  "Permission basis and restrictions",
  "許諾の根拠と制限"
 ],
 "写明许可协议、授权人或公开使用条款，以及允许 AI 处理的用途和限制。": [
  "Describe the license agreement, authorizing person or public-use terms, and the purposes and limits permitted for AI processing.",
  "ライセンス契約、許諾した人、または公開利用の条件と、AI 処理が認められる用途・制限を記載してください。"
 ],
 "我确认有权允许 AI 按上述用途处理所选版本，并在当前任务中生成和引用内容。": [
  "I confirm that I have the right to allow AI to process the selected version for the purpose above and to generate and quote content within this task.",
  "上記の用途で選んだ版を AI に処理させ、このタスク内で内容を生成・引用させる権限があることを確認します。"
 ],
 "允许并用于此任务": [
  "Allow and use for this task",
  "許可してこのタスクで使う"
 ],
 "取消": [
  "Cancel",
  "キャンセル"
 ],
 "只按已确认用途允许 AI 在当前任务中分析、生成和引用所选版本；公开来源也需有适用许可。移除会撤回本任务使用权。": [
  "Allow AI to analyze, generate and quote the selected version within this task only for the confirmed purpose; public sources also require an applicable license. Removing a material withdraws its usage permission for this task.",
  "確認した用途に限り、選んだ版をこのタスク内で AI が分析・生成・引用することを許可します。公開資料にも適用される許諾が必要です。タスクから外すと、このタスクでの利用許可を取り消します。"
 ],
 "更换方法只影响后续处理，仍有权读取的历史成果会保留。": [
  "Changing the method affects future processing only. Historical results you still have permission to read are retained.",
  "方法の変更は今後の処理にだけ適用されます。閲覧権限が残っている過去の成果は保持されます。"
 ],
 "若原资料或方法权限被撤回，相关历史内容将不可用。": [
  "If access to the original materials or method is withdrawn, the related historical content becomes unavailable.",
  "元の資料や方法の利用権限が取り消されると、関連する過去の内容は利用できなくなります。"
 ],
 "执行前的预估用于检查是否能开始；预留是最大可能占用，实结按返回用量与冻结价格计算。": [
  "The estimate before execution checks whether work can start. The reserve is the maximum possible amount held; settlement uses returned usage and the locked prices.",
  "実行前の見積もりで開始できるかを確認します。仮押さえは最大の確保額で、確定額は返された使用量と固定した単価で計算します。"
 ],
 "结果未知时继续保留预留，不记作零费用，也不自动退款或重发。": [
  "When the outcome is unknown, the reserve remains held. The cost is not recorded as zero, and no automatic refund or request retry is made.",
  "結果が不明な間は仮押さえを保持します。費用をゼロとして記録したり、自動で返金・再送したりはしません。"
 ],
 "单次任务内部成本保护上限": [
  "Internal cost protection limit per task",
  "タスクごとの内部費用保護上限"
 ],
 "这不是本次任务的报价；每次调用仍需通过剩余额度、价格和权限检查。": [
  "This is not a quote for this task. Every call must still pass remaining-allowance, price and permission checks.",
  "これは今回のタスクの見積価格ではありません。各呼び出しでは引き続き、残りの利用枠・単価・権限を確認します。"
 ],
 "已结算金额是本平台依据回传用量计算的内部成本，尚不代表已与提供方账单核销。": [
  "The settled amount is the platform's internal cost calculated from reported usage. It does not yet mean it has been reconciled with the provider's bill.",
  "確定額は、返された使用量に基づいて本サービスが計算した内部費用です。提供元の請求との照合が済んだことを意味するものではありません。"
 ],
 "尚未确认实际费用": [
  "Actual cost not yet confirmed",
  "実際の費用は未確認"
 ],
 "任务编号": [
  "Task ID",
  "タスク番号"
 ],
 "调用编号": [
  "Call ID",
  "呼び出し番号"
 ],
 "账本编号": [
  "Ledger ID",
  "台帳番号"
 ],
 "模型服务": [
  "Model service",
  "モデルサービス"
 ],
 "记录时间": [
  "Recorded at",
  "記録日時"
 ],
 "调用编号用于核对本平台的原始请求记录，不是提供方账单号。": [
  "The call ID identifies this platform's original request record; it is not a provider invoice number.",
  "呼び出し番号は本サービスの元のリクエスト記録を確認するためのもので、提供元の請求番号ではありません。"
 ],
 "用于本人备份恢复的校验指纹（不含正文、资料或方法授权）": [
  "Verification fingerprints for restoring my backup (no body text or material or method permissions)",
  "本人のバックアップ復元用の検証指紋（本文、資料・方法の利用許諾は含みません）"
 ],
 "只对本账户此前导出并通过服务器校验的纯事项成果恢复阅读与手改；涉及资料、本人或共享背景、外部依据、本人或共享方法的历史仍需重新核对。恢复不会重建方法选择、资料或AI许可、任务、额度。": [
  "Reading and manual editing are restored only for results from standalone tasks previously exported by this account and verified by the server. History involving materials, personal or shared context, external evidence, or personal or shared methods must be checked again. Restoration does not recreate method selections, material or AI permissions, tasks or allowances.",
  "このアカウントで以前に書き出し、サーバーの検証を通った独立したタスクの成果だけ、閲覧と手動編集を復元します。資料、個人・共有の背景、外部の根拠、個人・共有の方法を含む履歴は、再確認が必要です。方法の選択、資料や AI の利用許可、タスク、利用枠は復元しません。"
 ],
 "这个分身已经归档，不需要提醒。": [
  "This self is archived; no reminder is needed.",
  "この分身はアーカイブ済みのため、通知は不要です。"
 ],
 "不认识这个时区：请用 IANA 时区名，例如 Asia/Tokyo。": [
  "Unknown time zone: use an IANA time zone name, such as Asia/Tokyo.",
  "このタイムゾーンはわかりません。Asia/Tokyo のようなIANAのタイムゾーン名を使ってください。"
 ],
 "每日提醒已经有新的变化，请核对后再改；你的输入还在。": [
  "The daily reminder has changed. Check it before editing again; your input is still here.",
  "毎日の通知が変更されています。確認してから直してください。入力内容は残っています。"
 ],
 "按这个规则以后不会再提醒，请检查时间和时区。": [
  "This schedule has no future reminder. Check the time and time zone.",
  "このルールでは今後の通知がありません。時刻とタイムゾーンを確認してください。"
 ],
 "每日提醒已经有新的变化，请核对后再关闭。": [
  "The daily reminder has changed. Check it before turning it off.",
  "毎日の通知が変更されています。確認してからオフにしてください。"
 ],
 "原操作与恢复记录的内容不一致，没有重发。": [
  "The original operation does not match the recovery record's content. Nothing was resent.",
  "元の操作と復旧記録の内容が一致しないため、再送していません。"
 ],
 "创建回执无法确认，请保留操作编号。": [
  "The creation receipt could not be confirmed. Keep the operation ID.",
  "作成結果の記録を確認できません。操作番号を保管してください。"
 ],
 "当前方法已更换；这是当时方法生成的历史成果。": [
  "The current method has changed; this is a historical result generated with the method used at the time.",
  "現在の方法は変更されています。これは当時の方法で生成した過去の成果です。"
 ],
 "请选择已解析且获准用于本任务的资料。": [
  "Choose materials that have been parsed and are permitted for this task.",
  "解析済みで、このタスクでの利用が許諾された資料を選んでください。"
 ],
 "资料不存在，已删除，或不属于当前账户。": [
  "The material does not exist, has been deleted or does not belong to this account.",
  "資料が存在しないか、削除されたか、このアカウントのものではありません。"
 ],
 "资料版本已变化，请重新查看后选择。": [
  "The material version has changed. Review it before selecting it again.",
  "資料の版が変更されています。確認してから選び直してください。"
 ],
 "这份资料没有可读取的正文，请重新读取后再采用。": [
  "This material has no readable body text. Read it again before adopting it.",
  "この資料には読み取れる本文がありません。読み取りをやり直してから採用してください。"
 ],
 "本人选择供当前任务使用": [
  "Selected by me for use in the current task",
  "本人が現在のタスクでの利用を選択"
 ],
 "本人材料（旧版任务选择）": [
  "My own material (legacy task selection)",
  "本人の資料（旧版のタスク選択）"
 ],
 "资料使用声明不完整或超出当前任务范围，没有保存。": [
  "The material-use declaration is incomplete or exceeds this task's scope. It was not saved.",
  "資料の利用申告が不完全か、現在のタスクの範囲を超えているため、保存していません。"
 ],
 "这份资料暂不可用，请重新查看后选择。": [
  "This material is currently unavailable. Review it before selecting it again.",
  "この資料は現在利用できません。確認してから選び直してください。"
 ],
 "这份资料的使用权尚不确定，不能交给 AI 处理。": [
  "The usage rights for this material are unconfirmed, so it cannot be processed by AI.",
  "この資料の利用権限は未確認のため、AI に処理させることはできません。"
 ],
 "这份资料解析失败，请先重新读取正文。": [
  "Parsing this material failed. Read the body text again first.",
  "この資料の解析に失敗しました。先に本文を読み取り直してください。"
 ],
 "这份资料尚未完成解析，请读取正文后再采用。": [
  "This material has not finished parsing. Read the body text before adopting it.",
  "この資料の解析は未完了です。本文を読み取ってから採用してください。"
 ],
 "这份资料没有可读取的正文，请补充文字后再采用。": [
  "This material has no readable body text. Add text before adopting it.",
  "この資料には読み取れる本文がありません。文字を追加してから採用してください。"
 ],
 "请确认许可允许 AI 处理，并写明本任务用途与许可依据。": [
  "Confirm that permission allows AI processing, and describe the task purpose and permission basis.",
  "AI 処理が許諾されていることを確認し、このタスクでの用途と許諾の根拠を記載してください。"
 ],
 "资料使用声明不完整或超出当前任务范围，请重新确认。": [
  "The material-use declaration is incomplete or exceeds this task's scope. Confirm it again.",
  "資料の利用申告が不完全か、現在のタスクの範囲を超えています。確認し直してください。"
 ],
 "账户或空间已变化，原操作未重发。": [
  "The account or space changed. The original operation was not sent again.",
  "アカウントまたは空間が変わったため、元の操作は再送していません。"
 ],
 "创建恢复记录的编号不一致。": [
  "The creation recovery record's operation ID does not match.",
  "作成復旧記録の操作IDが一致しません。"
 ],
 "原操作的恢复记录已变化。": [
  "The original operation’s recovery record has changed.",
  "元の操作の復旧用記録が変更されています。"
 ],
 "本机无法保留恢复记录，未发送创建请求。": [
  "The recovery record could not be kept locally. No creation request was sent.",
  "本機に復旧記録を保持できないため、作成リクエストは送信していません。"
 ],
 "恢复记录已变化，没有清除。": [
  "The recovery record has changed and was not removed.",
  "復旧用記録が変更されているため、削除していません。"
 ],
 "操作已确认，但本机恢复记录未清除。": [
  "The operation is confirmed, but the local recovery record was not cleared.",
  "操作は確認できましたが、本機の復旧記録を消去できていません。"
 ],
 "原创建记录的内容不一致，没有重发。": [
  "The original creation record does not match. The request was not sent again.",
  "元の作成記録の内容が一致しないため、再送していません。"
 ],
 "尚未查到创建回执，原请求可能仍在处理。请稍后只核对结果，不要重复建立。": [
  "No creation receipt was found yet; the original request may still be processing. Check the result again later without creating another self.",
  "作成結果の記録はまだ見つかりません。元のリクエストが処理中の可能性があります。重複して作成せず、しばらくしてから結果だけを確認してください。"
 ],
 "分身曾经建立成功，但现在已不可用；没有重新建立。": [
  "The self was created successfully but is now unavailable. No replacement was created.",
  "分身は作成済みですが、現在は利用できません。新たには作成していません。"
 ],
 "创建结果尚未确认，请先核对结果。": [
  "The creation result is not confirmed yet. Check the result first.",
  "作成結果はまだ確認できていません。先に結果を確認してください。"
 ],
 "分身已经有另一份提醒设置，未覆盖。请打开分身核对时间或暂停状态。": [
  "This self already has different reminder settings; they were not overwritten. Open the self to check the time or paused state.",
  "この分身には別の通知設定があり、上書きしていません。分身を開いて時刻や一時停止の状態を確認してください。"
 ],
 "上次请求尚未确认，输入已保留，请先核对原请求。": [
  "The previous request is not yet confirmed. Your input is saved; check the original request first.",
  "前回のリクエストは未確認です。入力内容は保持しています。先に元のリクエストを確認してください。"
 ],
 "{n} 组已保存成果可恢复阅读与手改。": [
  "{n} {n:set|sets} of saved results can be restored for reading and manual editing.",
  "保存済みの成果 {n} 組を閲覧・手動編集できるように復元できます。"
 ],
 "任务": [
  "Task",
  "タスク"
 ],
 "关闭提示": [
  "Close notice",
  "案内を閉じる"
 ],
 "这个任务": [
  "this task",
  "このタスク"
 ],
 "当前设置已变化，这份历史成果仍可阅读和手动修改。": [
  "The current settings have changed. You can still read and manually edit this historical result.",
  "現在の設定は変わっています。この過去の成果は引き続き閲覧・手動編集できます。"
 ]
};
