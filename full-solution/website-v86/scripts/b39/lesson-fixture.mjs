// v3 Q05–Q07 acceptance (2026-11-15): the synthetic Excel order lesson of the handoff (docs/Three_Product_Handoff_v3/
// tests/example-teaching-skill/, spec/02 §5) as a fixed teaching version: the original order table with its sheet row
// numbers (rows 27–30), a screen recording given as its text alternative with time codes, the author's private notes
// (not shareable), four steps (copy, mark duplicates, reconcile the table deterministically, explain against a rubric)
// and the four starting points. Synthetic, for development only.
import {readFileSync} from 'node:fs';
// Exact synthetic rows described below; keep the fixture beside this runner, independent of historical parent folders.
const PKG=new URL('./',import.meta.url);
export const ORDERS=readFileSync(new URL('orders.csv',PKG),'utf8');
export const CLIP=['02:12 先把原表另存为“订单表-工作副本”，之后只改副本。','02:25 选中订单号和商品号两列，打开筛选。',
 '02:38 只把“订单号 + 商品号”都相同的行标黄；只有订单号相同、商品不同的行不标。','02:47 回到原表核对行号，确认原表没有被改动。'];
export function lessonGuidance(version='1.0.0',extra={}){
 const steps=[
  {id:'copy',instruction:'把原表另存一份工作副本，之后只改副本。',why:'原表要留着，核对时才有依据。',required_inputs:[],expected_artifact:{type:'checklist',fields:['copy_name']},completion_rule:{type:'required_fields',fields:['copy_name']},
   transitions:[{condition:'valid',next:'duplicates'},{condition:'invalid',next:'copy'}],failure_help:'先看录屏 02:12 的示范：另存为一个新文件，文件名里写上“工作副本”。'},
  {id:'duplicates',instruction:'用订单号和商品号的组合标出疑似重复的行。',why:'同一订单可以有不同商品，只看订单号会误删。',required_inputs:[],expected_artifact:{type:'text',fields:['duplicate_keys']},completion_rule:{type:'required_fields',fields:['duplicate_keys']},
   transitions:[{condition:'valid',next:'verify'},{condition:'invalid',next:'duplicates'}],failure_help:'把订单号和商品号放在一起看：A-01 / X 和 A-01 / Y 是两条不同的记录。'},
  {id:'verify',instruction:'删除确认的重复行，贴上整理后的表格（保留行号列），核对行数和金额差额。',why:'删掉的金额要能解释：等于确认的重复行金额。',required_inputs:[],expected_artifact:{type:'text',fields:['result_table']},
   completion_rule:{type:'table_reconcile',field:'result_table',key_columns:['order','sku'],amount_column:'amount',reference_csv:ORDERS,expected_difference:240},
   transitions:[{condition:'valid',next:'explain'},{condition:'invalid',next:'verify'}],failure_help:'对照原表行号：只删确认重复的那一行，不同商品的记录保留。'},
  {id:'explain',instruction:'用两三句话说明删掉了哪一行、为什么，写出原表行号。',why:'能说清楚依据，下次换一张表也能做。',required_inputs:[],expected_artifact:{type:'text',fields:['explanation']},
   completion_rule:{type:'rubric',rubric_ids:['traceable'],pass_level:2},transitions:[{condition:'valid',next:'END'},{condition:'invalid',next:'explain'}],failure_help:'写出删掉的那一行在原表里的行号，以及为什么它是重复。'},
 ];
 return{schema_version:'1.0',skill_id:'reconcile-sample-orders',version,title:'检查合成 Excel 订单表',description:'按订单号和商品号的组合找出重复订单，并核对金额差额。合成样例，只用于开发验证。',
  author:{display_name:'合成作者',verification:'self_declared'},license:'作者本人撰写的合成样例，仅限开发验证',visibility:'private',
  intended_users:['会基本表格操作的成人学习者'],goals:['保留原表，按组合键删掉确认的重复行，金额差额能解释'],out_of_scope:['替学员改真实客户的表'],prerequisites:[],
  input_schema:{type:'object',properties:{},required:[]},
  materials:[{id:'clip',title:'录屏：复制原表并标记重复',rights:'own_work',shareable:true,source:'录屏 02:12–02:47（文字替代）',excerpt:CLIP.join('\n\n')},
   {id:'orders',title:'合成订单表',rights:'own_work',shareable:true,source:'orders.csv 第 27–30 行',excerpt:ORDERS.trim()},
   {id:'notes',title:'作者备课记录',rights:'own_work',shareable:false,excerpt:'AUTHOR-PRIVATE 只给自己看的备课记录'}],
  permissions:{tools:['form','artifact_check'],network:false,data_scope:'none'},
  steps,rubric:[{id:'traceable',criterion:'说明能指到原表的行号',levels:['没有','部分','能']}],escalation:['涉及真实客户数据时，先取得授权再继续'],
  tests:[{id:'t-typical',category:'typical',input:{},expected:'进入第一步',expect:{outcome:'enter_step',step:'copy'}}],
  entries:{has_work:'verify',advanced:'verify',mobile_preview:'copy'},changelog:'',...extra};
}
/** Result tables a learner may paste. The sheet's row numbers come along in the `row` column. */
export const TABLES={
 // the answer: row 29 (A-01 / X again, 240) removed
 correct:'row,order,sku,amount,currency\n27,A-01,X,240,JPY\n28,A-01,Y,100,JPY\n30,A-02,Y,300,JPY\n',
 // 已有稿，发现少了行: de-duplicated by order number alone — rows 28 and 29 gone, 340 removed
 draftLost:'row,order,sku,amount,currency\n27,A-01,X,240,JPY\n30,A-02,Y,300,JPY\n',
 // a draft that kept the duplicate (row 29) and dropped row 28
 draftDup:'row,order,sku,amount,currency\n27,A-01,X,240,JPY\n29,A-01,X,240,JPY\n30,A-02,Y,300,JPY\n',
 // Power Query output: tab separated, other column order, no row column, other row order, currency signs, CRLF
 powerQuery:'sku\torder\tamount\tcurrency\r\nY\tA-02\t¥300\tJPY\r\nX\tA-01\t¥240\tJPY\r\nY\tA-01\t¥100\tJPY\r\n',
};
