/* Offline interactive gravity and magnetic modelling studio. */
'use strict';
window.ForwardLab=(()=>{
const P=window.ForwardPhysics,T=window.ForwardTerrain,$=id=>document.getElementById(id),copy=P.clone;
let state=P.example(2),selected=0,result=null,worker=null,revision=0,timer=0,history=[],future=[],draft=[],drawing=false,editPlot=null,mapPlot=null,curvePlot=null,drag=null,hover=null,view={yaw:Math.PI/4,pitch:Math.PI/6,zoom:1,panX:0,panY:0},sceneFocus=new URLSearchParams(location.search).has('experiment')||new URLSearchParams(location.search).has('comparison'),lastSceneCamera=null,faces=[],curveView=null,mapView=null,surfaceView={yaw:-.55,pitch:.65,zoom:1},surfacePoints=[];
let jointStudio;
const parked=new Map();
const colors=['#2677ba','#d05242','#cd8a31','#755cc5','#399079','#ce689c','#374151'];
const section=document.createElement('section');section.id='forwardLab';section.className='forward-lab';
section.innerHTML=`
<div class="fw-heading"><div><span class="eyebrow">10 / POTENTIAL FIELD · MODEL STUDIO</span><h1>重磁正演与建模</h1><p>给每个地质体设置密度和磁化率差，在同一条测线上对照重力异常与总场磁异常。</p></div><div class="fw-entry-links"><a href="body-comparisons.html" class="fw-entry">典型体三分量对比 ↗</a><a href="regular-bodies.html" class="fw-entry">规则体实验与两页图册 ↗</a><a href="forward.html" class="fw-entry" target="_blank">独立工作区 ↗</a></div></div>
<div class="fw-bar"><div class="fw-segment"><button data-fw-dimension="2">二维剖面</button><button data-fw-dimension="3">三维空间</button></div><button id="fwBoard" class="fw-primary">载入 DAT 六体</button><select id="fwPreset" aria-label="载入示例"><option value="">载入示例…</option><option value="topo-linear">topo.dat · 线性同源六体</option><option value="topo-board">topo.dat · 白板六体重磁正演</option><option value="topo-bodies">topo.dat · 正负异常体</option><option value="topo-layers">topo.dat · 陡倾岩性带</option><option value="reference">原 MATLAB 三异常体</option><option value="sphere">球体与低密度空洞</option><option value="blank">空白模型</option></select><button id="fwUndo">↶ 撤销</button><button id="fwRedo">↷ 重做</button><span class="fw-grow"></span><button id="fwImport">打开模型</button><button id="fwSave">保存模型 JSON</button><input id="fwFile" type="file" accept=".json,application/json" hidden></div>
<div class="panel fw-magnetic">
  <div class="fw-fields">
    <label>地质体<select id="fwMagBody"></select></label>
    <label>磁化率差 Δχ / SI<input id="fwChi" type="number" step="any" min="-1" max="1"></label>
    <label>地磁总强度 F / nT<input id="fwStrength" type="number" min="0" max="100000" step="any"></label>
    <label>磁倾角 I / °<input id="fwInclination" type="number" min="-90" max="90" step="any"></label>
    <label>磁偏角 D / °<input id="fwDeclination" type="number" min="-180" max="180" step="any"></label>
    <button id="fwApplyMag" class="fw-primary">应用磁性参数</button>
  </div>
  <p class="fw-hint" id="fwMagNote" role="status"></p>
  <details class="fw-linear" id="fwLinear">
    <summary>物性约束 · ρ = aκ + b <span id="fwLinearBadge"></span></summary>
    <p class="fw-hint">κ 是绝对磁化率，上方输入的 Δχ = κ − κ₀。背景也在这条直线上，因此 Δρ = aΔχ。预填系数仅用于演示。</p>
    <div class="fw-fields">
      <label>应用时保留<select id="fwKeep"><option value="chi">磁化率差 Δχ</option><option value="rho">绝对密度 ρ</option></select></label>
      <label>斜率 a<input id="fwLinearA" type="number" step="any" value="5"></label>
      <label>截距 b / g·cm⁻³<input id="fwLinearB" type="number" step="any" value="2.5"></label>
      <button id="fwLink" class="fw-primary">启用线性约束</button>
      <button id="fwUnlink">解除约束</button>
    </div>
    <p class="fw-hint" id="fwLinearNote" role="status"></p>
    <div class="fw-linear-data"><table aria-label="线性约束下的模型物性">
      <thead><tr><th>地质体</th><th>κ / SI</th><th>ρ / g·cm⁻³</th><th>Δχ / SI</th><th>Δρ / g·cm⁻³</th></tr></thead>
      <tbody id="fwLinearRows"></tbody>
    </table></div>
  </details>
</div>
<button id="fwResultsJump">查看正演结果 ↓</button> <button id="fwTraditionalToggle" class="fw-traditional-entry" aria-expanded="false" aria-controls="fwTraditional">传统二维重力正演 · 量板法 / 多边形截面法 ↗</button>
<section id="fwTraditional" class="panel fw-traditional" aria-labelledby="fwTraditionalTitle" hidden></section>
<div class="fw-grid"><aside class="panel fw-controls"><div class="fw-title"><h2>模型构建</h2><span id="fwBodyCount" class="fw-tag"></span></div><div class="fw-add"><select id="fwNewKind" aria-label="新异常体类型"><option value="polygon">自定义多边形 / 拉伸体</option><option value="box">矩形 / 长方体</option><option value="sphere">圆形 / 球体</option><option value="ellipsoid">椭圆 / 椭球体</option><option value="cylinder">椭圆 / 直立柱体</option></select><button id="fwAdd">＋添加</button></div><div id="fwBodyList" class="fw-body-list"></div>
<div id="fwBodyForm"><div class="fw-fields"><label class="fw-full">名称<input id="fwName" maxlength="80"></label><label>绝对密度 / g·cm⁻³<input id="fwRho" type="number" min="0" max="10" step="0.05"></label><label>背景密度 / g·cm⁻³<input id="fwBackground" type="number" min="0" max="10" step="0.05"></label><div class="fw-full fw-density" id="fwContrast"></div><label>中心 x / m<input id="fwX" type="number" step="10"></label><label>中心深度 z / m<input id="fwZ" type="number" step="10"></label><label>东西全长 / m<input id="fwSx" type="number" min="1" step="10"></label><label>垂向全长 / m<input id="fwSz" type="number" min="1" step="10"></label><label class="fw-3d">中心 y / m<input id="fwY" type="number" step="10"></label><label class="fw-3d">走向全长 / m<input id="fwSy" type="number" min="1" step="10"></label><label class="fw-3d fw-full">水平走向角 / °<input id="fwYaw" type="number" min="-360" max="360" step="5"></label></div><div class="fw-actions"><button id="fwApply" class="fw-primary">应用参数</button><button id="fwDuplicate">复制</button><button id="fwDelete">删除</button><button id="fwBodyUp" title="在地质体列表中上移一位">上移</button><button id="fwBodyDown" title="在地质体列表中下移一位">下移</button></div><details class="fw-vertices"><summary>精确编辑多边形顶点</summary><p>每行 x,z（米），按边界顺序。拖动白点修改，双击边增加顶点，右击白点删除。</p><textarea id="fwVertices" rows="6" aria-label="多边形顶点"></textarea><button id="fwApplyVertices">应用顶点坐标</button></details></div>
<p id="fwNotice" class="fw-notice" role="status">选择异常体，或在剖面中画一个。</p>
<details class="fw-settings" open><summary>空间与观测设置</summary><div class="fw-fields"><label class="fw-2d">左边界 x / m<input id="fwLeftX" type="number" step="any"></label><label>水平宽度 / m<input id="fwWidth" type="number" min="100" max="20000" step="100"></label><label><span id="fwDepthLabel">深度范围 / m</span><input id="fwDepth" type="number" min="100" max="20000" step="100"></label><label class="fw-3d">南北范围 / m<input id="fwNorth" type="number" min="100" max="20000" step="100"></label><label><span id="fwHeightLabel">观测离地高度 / m</span><input id="fwHeight" type="number" min="0" step="10"></label><label class="fw-full fw-2d">二维正演方法<select id="fwMethod"><option value="standard">标准二维 · 无限走向</option><option value="legacy">原 MATLAB 兼容 · 单位厚度</option></select></label><label class="fw-2d fw-full">标准二维的重叠处理<select id="fwOverlap"><option value="add">物性差线性叠加</option><option value="replace">后列地质体覆盖前列地质体</option></select></label><label class="fw-2d fw-full">兼容模式单元大小<select id="fwCell"><option value="10">10 × 10 m（原程序）</option><option value="20">20 × 20 m</option><option value="40">40 × 40 m</option></select></label><label class="fw-3d">曲面/拉伸体离散<select id="fwResolution"><option value="6">快速 · 6 格/轴</option><option value="10">平衡 · 10 格/轴</option><option value="16">精细 · 16 格/轴</option><option value="24">高精度 · 24 格/轴</option></select></label><label class="fw-3d">平面观测网格<select id="fwGrid"><option value="21">21 × 21</option><option value="29">29 × 29</option><option value="41">41 × 41</option><option value="61">61 × 61</option><option value="101">101 × 101</option></select></label><label>相对噪声 / %<input id="fwNoise" type="number" min="0" max="50" step="0.1"></label><label>噪声种子<input id="fwSeed" type="number" min="0" max="1000000000" step="1"></label></div><button id="fwApplySettings">应用观测设置</button></details><details class="fw-settings fw-2d" id="fwTerrainSettings"><summary>地层构造与联动导入</summary>
<div class="fw-actions fw-terrain-actions"><button id="fwTopoImport">导入地表与测点并预览</button><input id="fwTopoFile" type="file" accept=".dat,.txt,.csv,text/plain,text/csv" hidden></div>
<label class="fw-option"><input id="fwKeepBodies" type="checkbox" checked>导入时保留当前地质体</label>
<p id="fwTerrainInfo" class="fw-hint" role="status">第 1 列 x，第 2 列 z，均为米，z 向下为正。导入后逐点计算。</p>
<div class="fw-layer-form">
<h3>倾斜地层</h3><label class="fw-option"><input id="fwPreviewLayers" type="checkbox" checked>在剖面中预览层界</label><p class="fw-hint" id="fwLayerPreviewStatus"></p>
<label for="fwLayerLayout">界面布置</label>
<select id="fwLayerLayout"><option value="contacts">沿测线左右分带</option><option value="stack">上下叠置的平行层</option><option value="horizon">自定义折线层界</option></select>
<div class="fw-fields fw-bed-controls"><label>调节岩性<select id="fwLayerTuneSelect"></select></label><label>密度差 Δρ / g·cm⁻³<input id="fwLayerTuneDensity" type="number" step="any"></label><label id="fwLayerTuneThicknessLabel" hidden>垂厚 / m<input id="fwLayerTuneThickness" type="number" step="any"></label></div>
<div class="fw-contact-form" id="fwContactForm">
<label for="fwContacts">从左到右，每行填地表 x、底界 x，可用 | 添加中间折点 x,z</label>
<textarea id="fwContacts" rows="6" spellcheck="false" placeholder="地表 x, 底界 x | 折点 x,z"></textarea>
<label for="fwContactBeds">从左到右，每行填岩性名称、Δρ (g/cm³)</label>
<textarea id="fwContactBeds" rows="7" spellcheck="false"></textarea>
<p class="fw-hint">上端沿实测地表，下端固定在模型底界。每条界线共用两侧边界，更新时替换这组地层。</p>
<button id="fwApplyContacts">应用陡倾界线</button>
</div>
<div class="fw-contact-form" id="fwHorizonForm" hidden>
<label for="fwHorizonText">从浅到深，每行一条界面，用 | 分隔 x,z 折点</label>
<textarea id="fwHorizonText" rows="4" spellcheck="false"></textarea>
<label for="fwHorizonBeds">从浅到深，每行填岩性名称、Δρ (g/cm³)</label>
<textarea id="fwHorizonBeds" rows="4" spellcheck="false">上部岩层, -0.5
中部岩层, +0.8
下部岩层, -0.5</textarea>
<button id="fwApplyHorizons">应用折线层界</button>
</div>
<div class="fw-contact-form" id="fwStackForm" hidden>
<div class="fw-fields"><label>左边界 x / m<input id="fwLayerX1" type="number" step="any"></label><label>右边界 x / m<input id="fwLayerX2" type="number" step="any"></label><label>视倾角 / °<input id="fwLayerDip" type="number" step="0.1" value="-8.5"></label><label>最浅垂直埋深 / m<input id="fwLayerBurial" type="number" min="1" step="any" value="50"></label></div>
<label for="fwLayerBeds">从上到下，每行填岩性名称、垂厚 (m)、Δρ (g/cm³)</label>
<textarea id="fwLayerBeds" rows="4" spellcheck="false">低密度层, 11, -0.5
高密度层, 11, +0.8
低密度层, 11, -0.5
高密度层, 11, +0.8</textarea>
<p class="fw-hint">正倾角向右下倾。按最小垂直埋深定位顶界，超出模型底界的部分会截去。</p>
<button id="fwAddLayers">添加平行地层</button>
</div></div></details></aside>
<div class="fw-work"><div class="fw-models"><article class="panel fw-scene fw-3d" id="fwSceneCard"><div class="fw-title"><h2>三维密度模型</h2><button data-fw-fullscreen="fwSceneCard" title="全屏">⛶</button></div><div class="fw-view-tools"><button data-fw-view="iso">斜视</button><button data-fw-view="top">俯视</button><button data-fw-view="front">正视</button><button data-fw-view="side">侧视</button><button data-fw-view="reset">复位</button><button id="fwFocusBody">定位选中体</button><label><input id="fwSceneRefs" type="checkbox" checked>空间参照</label><label><input id="fwWire" type="checkbox">线框</label></div><canvas id="fwScene" tabindex="0" aria-label="拖动旋转三维模型，Shift或右键平移，滚轮缩放，点击选体，方向键旋转"></canvas><div class="fw-view-tools"><label>透明度<input id="fwOpacity" type="range" min="0.15" max="1" step="0.05" value="0.7"></label><label>垂向放大<select id="fwExaggeration"><option value="1">1× 等比例</option><option value="1.5">1.5×</option><option value="2">2×</option><option value="3">3×</option></select></label></div><p class="fw-hint">拖动旋转 · 滚轮缩放 · Shift/右键平移 · 点击选体<br>红线：地表测线；橙线：所选体中心截面；右下角方位随旋转同步。<br>俯视与场图一致：东向右、北向上。垂向放大仅影响显示。</p><details class="fw-camera-controls"><summary>相机与垂向比例</summary><div class="fw-view-tools"><label>水平转角 <input id="fwSceneTurn" type="range" min="-180" max="180" step="1"></label><label>俯仰 <input id="fwSceneTilt" type="range" min="-88" max="90" step="1"></label><label>缩放 <input id="fwSceneZoom" type="range" min=".25" max="5" step=".05"></label></div></details><p id="fwSpatialReadout" class="fw-spatial-readout"></p></article>
<article class="panel fw-editor" id="fwEditorCard"><div class="fw-title"><h2 id="fwEditorTitle">局部 X–Z 模型草图</h2><button data-fw-fullscreen="fwEditorCard" title="全屏编辑">⛶</button></div><div class="fw-view-tools"><button id="fwDraw">✎ 画多边形</button><button id="fwFinish" hidden>完成</button><button id="fwCancelDraw" hidden>取消</button><button id="fwFitEdit">适应范围</button><button id="fwEditZoomIn" aria-label="放大剖面">＋</button><button id="fwEditZoomOut" aria-label="缩小剖面">−</button><label><input id="fwSnap" type="checkbox" checked>10 m 吸附</label></div><div class="fw-editor-density" id="fwEditorDensity" hidden>
<label for="fwDeltaRhoEditor">密度差 Δρ / g·cm⁻³</label>
<input id="fwDeltaRhoEditor" type="number" step="any" aria-describedby="fwEditorDensityTarget fwEditorDensityHelp">
<button id="fwApplyDeltaRho">应用密度差</button>
<small id="fwEditorDensityTarget"></small>
<small id="fwEditorDensityHelp" role="status">正值为高密度，负值为低密度。</small>
</div><canvas id="fwEditor" tabindex="0" aria-label="模型剖面：拖动顶点或内部编辑，点击绘制，回车闭合，Escape取消"></canvas><p class="fw-hint"><span class="fw-source-hint">拖动轮廓手柄改变形状或尺寸 · 拖动内部移动 · 双击边加点 · Shift拖动平移</span><br><span class="fw-3d">三维草图为旋转前局部形状；走向和厚度在左侧设置。</span><span id="fwSectionObs" hidden>绿线为地表，点为观测站。z 向下，地表高程 h = −z。</span></p><div class="fw-colorbar fw-3d"><span>低密度</span><i></i><span>高密度</span><span id="fwDensityScale"></span></div></article></div>
<div class="panel fw-run"><div><b id="fwStatus" role="status">准备计算</b><p id="fwMethodNote"></p></div><button id="fwCalculate" class="fw-primary">重磁正演 ↻</button><label><input id="fwAuto" type="checkbox" checked>自动更新</label><progress id="fwProgress" max="1" value="0" hidden></progress></div>
<div class="fw-output"><article class="panel fw-map fw-3d" id="fwMapCard"><div class="fw-title"><h2>平面异常</h2><div class="fw-segment"><button data-fw-field="g" aria-pressed="true">重力 g_z</button><button data-fw-field="dt" aria-pressed="false">磁法 ΔT</button><button data-fw-field="rtp" aria-pressed="false">化极 RTP</button></div><button data-fw-fullscreen="fwMapCard">⛶</button></div><div class="fw-view-tools"><label>场图样式<select id="fwMapStyle"><option value="heat">填色 + 等值线</option><option value="contour">等值线</option><option value="surface">三维曲面</option></select></label><button id="fwContinueMap" disabled>数据处理 ↗</button><button id="fwInvertMap" class="fw-primary" disabled>三维反演 ↗</button><button id="fwFitMap">复位</button><button id="fwMapZoomIn" aria-label="放大场图">＋</button><button id="fwMapZoomOut" aria-label="缩小场图">−</button><label><input id="fwStations" type="checkbox">观测网格</label></div><canvas id="fwMap" tabindex="0" aria-label="重磁异常平面图，悬停读数，点击设置剖面，滚轮缩放，Shift拖动平移"></canvas><p class="fw-hint" id="fwMapReadout">悬停读取异常 · 点击设置测线 · 拖动红色端点 · 滚轮缩放 · Shift拖动平移</p></article>
<article class="panel fw-curve" id="fwCurveCard"><div class="fw-title"><h2>重磁剖面对比</h2><button class="fw-2d" id="fwPairPNG">↓ 双列图 PNG</button><button data-fw-fullscreen="fwCurveCard">⛶</button></div><div class="fw-view-tools"><label><input id="fwContributions" type="checkbox" checked>分体曲线</label><label class="fw-2d">横轴<select id="fwCurveAxis"><option value="x">水平 x</option><option value="west">水平 x（从大到小）</option><option value="d">测线累计距离</option><option value="i">站号</option></select></label><button id="fwFitCurve">适应曲线</button><button id="fwCurveZoomIn" aria-label="放大曲线">＋</button><button id="fwCurveZoomOut" aria-label="缩小曲线">−</button><button id="fwContinue" disabled>数据处理 ↗</button><button id="fwInvertProfile" disabled title="使用原始磁异常 ΔT 进行反演，剖面至少需要 9 个测点">重磁剖面反演 ↗</button></div>
<div class="fw-view-tools fw-pole-tools">
  <div class="fw-segment" role="group" aria-label="磁法剖面显示">
    <button data-mag-mode="dt" aria-pressed="true">原始 ΔT</button>
    <button data-mag-mode="rtp" aria-pressed="false">化极 RTP</button>
    <button data-mag-mode="compare" aria-pressed="false">前后对比</button>
  </div>
  <div class="fw-field-angles">
    <label title="从水平面向下为正，范围 −90° 至 90°">磁倾角 I <input id="fwCurveI" type="number" min="-90" max="90" step="any" required>°</label>
    <label title="从正北向东为正，范围 −180° 至 180°">磁偏角 D <input id="fwCurveD" type="number" min="-180" max="180" step="any" required>°</label>
    <button id="fwApplyAngles">应用角度</button>
  </div>
  <button class="fw-2d" data-profile-dat="rtp" disabled>↓ 化极 mag_rtp.dat</button>
</div>
<p class="fw-hint fw-pole-note" id="fwPoleNote" role="status"></p>
<p class="fw-hint" id="fwReliefSummary" hidden></p><div class="fw-paired">
  <div class="fw-channel">
    <h3 class="fw-2d"><i></i>重力正演 <span>g_z · mGal</span><button data-profile-dat="g" disabled>↓ grav.dat</button></h3>
    <canvas id="fwCurve" tabindex="0" aria-label="重力异常 g_z（mGal），悬停读数，滚轮缩放，拖动平移"></canvas>
    <canvas id="fwDensityModel" class="fw-2d" aria-label="地下密度差 Δρ，单位 g/cm³"></canvas>
  </div>
  <div class="fw-channel">
    <h3 class="fw-2d"><i id="fwMagSwatch"></i>磁法正演 <span id="fwMagUnits">ΔT · nT</span><button data-profile-dat="dt" disabled>↓ 原始 mag.dat</button></h3>
    <canvas id="fwMagCurve" tabindex="0" aria-label="总场磁异常 ΔT（nT），悬停读数，滚轮缩放，拖动平移"></canvas>
    <canvas id="fwChiModel" class="fw-2d" aria-label="地下磁化率差 Δχ，SI"></canvas>
  </div>
</div>
<p class="fw-hint fw-2d fw-property-hint" id="fwPairInfo"></p><div class="fw-view-tools fw-station-scrub"><label>查看测点 <input id="fwResultStation" type="range" min="0" max="0" value="0" aria-label="沿结果测线查看测点"><output id="fwResultStationNo"></output></label></div><div id="fwCurveLegend" class="fw-curve-legend"></div><p id="fwCurveReadout" class="fw-hint">悬停任一曲线，同时查看重力与磁法读数。</p><div class="fw-profile-fields fw-flat-only"><label>x₁<input id="fwX1" type="number" step="10"></label><label class="fw-3d">y₁<input id="fwY1" type="number" step="10"></label><label>x₂<input id="fwX2" type="number" step="10"></label><label class="fw-3d">y₂<input id="fwY2" type="number" step="10"></label><label>点数<input id="fwNProfile" type="number" min="2" max="501"></label><button id="fwApplyProfile">更新测线</button></div></article></div>
<article class="panel fw-slice fw-3d" id="fwSliceCard"><div class="fw-title"><h2>真实空间切片</h2><select id="fwSlicePlane" aria-label="切片方向"><option value="xz">X–Z / 沿 y 剖切</option><option value="yz">Y–Z / 沿 x 剖切</option><option value="xy">X–Y / 沿深度剖切</option></select><label><span id="fwSliceAxis">y = </span><output id="fwSliceYOut">1000 m</output><input id="fwSliceY" type="range" min="0" max="2000" step="10" value="1000"></label><button data-fw-fullscreen="fwSliceCard">⛶</button></div><canvas id="fwSlice" aria-label="可调整北坐标的真实空间密度切片"></canvas><p class="fw-hint">滑动剖切位置查看内部，包含旋转。重叠体密度差相加，显示叠加后的绝对密度。</p></article></div></div>
<div class="panel fw-export"><div class="fw-title"><h2>模型与结果导出</h2><span id="fwStats" class="fw-tag">—</span></div><div class="fw-actions"><button id="fwPNG" class="fw-primary">↓ 重磁组合图 PNG</button><button id="fwScenePNG" class="fw-3d">↓ 当前三维视图</button><button data-profile-dat="g" disabled>↓ 重力 grav.dat</button><button data-profile-dat="dt" disabled>↓ 磁法 mag.dat</button><button id="fwCSV">↓ 剖面 CSV</button><button id="fwMapCSV" class="fw-3d">↓ 平面网格 CSV</button><button id="fwMatlab">↓ 重力 MATLAB 脚本</button></div><p class="fw-hint">DAT 按测点原顺序导出三列，依次为 x（m）、z（m，向下为正）和曲线上的合成异常。重力单位为 mGal，磁法单位为 nT。文件无表头，列间用制表符分隔。</p><p class="fw-hint" id="fwExportNote">自动保存在本浏览器，也可用 JSON 迁移；CSV 同时含 g_z（mGal）、ΔT（nT）、无噪声结果与分体贡献。组合图包含两条剖面和当前场图。</p></div>
<details class="panel fw-explain"><summary>计算方法、原程序对应关系与操作帮助</summary><p>x 向东、y 向北、z 为向下的坐标。平面测线 z = −离地高度；导入测点时用各点 z，再减去设定的离地高度。输入绝对密度（g/cm³），计算 Δρ = (ρ − ρ背景) × 1000 kg/m³，输出向下 g_z（mGal）。正密度差在上方产生正异常。</p><p><b>磁法正演</b>　Δχ = χ体 − χ背景（SI），只计算均匀主场下的感应磁化，忽略剩磁和退磁。ΔT 为异常磁场沿主场方向的投影（nT）。D 从正北向东为正，I 向下为正。模型化极在原测点以相同场强、垂直磁化和垂直投影重新正演，不对实测数据做频域滤波。两组结果使用同一相对噪声。二维沿南北无限延伸，正北水平磁化不产生外部异常。三维用球体偶极子或棱柱解析核。兼容模式按单位走向厚度的点偶极子求和。地形引力单独加入重力通道。二维测点恰在磁性边界时，磁场向上偏移 1 mm 取样，尖角附近请设实际观测高度。 参见 <a href="https://www.fatiando.org/harmonica/latest/api/generated/harmonica.total_field_anomaly.html" target="_blank" rel="noreferrer">Harmonica 总场投影</a> 与 <a href="https://www.fatiando.org/choclo/latest/api/generated/choclo.prism.magnetic_field.html" target="_blank" rel="noreferrer">Choclo 棱柱磁场</a>。</p><p><b>原 MATLAB 兼容：</b>复现 Potential_Field_2D_three_bodies/forward_1_3.m 的点核 GΔρ(z−zobs)/r³·dx·dz，G=6.67×10⁻¹¹，默认 10 m 网格，重叠单元由列表后面的体覆盖。这是单位走向厚度近似，与无限走向二维幅值不同。二维下载入“原 MATLAB 三异常体”恢复相同背景、41 个测点和零噪声。</p><p><b>标准二维：</b>多边形边界积分，y 无限延伸；圆、椭圆用 64 边形近似。<b>三维：</b>长方体八角点解析式、球体解析式；椭球、直立柱体、多边形拉伸体按精度离散为解析棱柱。提高精度比较结果可评估几何离散误差。走向角绕局部 x 中心和 y 中心旋转，三维各体密度差线性叠加，重叠区相加。</p><p>噪声沿用原程序的相对均匀扰动 g×[1+U(−p,p)/100]，固定种子可复现。平面、剖面使用各自的噪声样本，分体贡献无噪声。模型变更后标记旧结果并暂停结果导出。文件模式若禁止 Worker，自动采用分段计算。</p><p>模型编辑：拖动白色顶点或内部；双击边插点，右击顶点删点。绘制时单击加点、回车完成、Escape取消。Ctrl+Z 撤销、Ctrl+Shift+Z 重做。三维方向键旋转、+ / − 缩放。曲线拖动平移、滚轮缩放、悬停读数。各图支持全屏。</p><p>参考：<a href="https://www.fatiando.org/choclo/latest/api/generated/choclo.prism.gravity_u.html" target="_blank" rel="noreferrer">Choclo / Nagy 棱柱解析核</a> · <a href="https://legacy.fatiando.org/api/gravmag.talwani.html" target="_blank" rel="noreferrer">Talwani 二维多边形</a>。下载脚本提供 MATLAB rotate3d、数据光标和模型色标预览。</p></details>`;
(document.querySelector('main')||document.body).append(section);
const groundEditor=window.mountGroundEditor({
  getModel:()=>state,commit,resetView:()=>{
    sectionView=null;cursorIndex=null;curveView=null;
    $('fwSnap').checked=false;
    jointStudio?.resetView();
    render();
  }
});
const sectionTools=window.mountForwardSection(section,{
  groundEditor,
  getModel:()=>state,commit,redraw:drawEditor,plot:()=>editPlot,editPoint,
  resetView:()=>{sectionView=null;cursorIndex=null;},
  stopDrawing:()=>{if(drawing)toggleDraw(false);}
});
const traditionalPanel = $('fwTraditional');
const traditionalToggle = $('fwTraditionalToggle');
const traditional = window.mountTraditional2D(traditionalPanel, () => ({ state, selected }));
let traditionalOpen = false;
function syncTraditional() {
  const events=Boolean(state.events?.some(e=>e.enabled));
  traditionalToggle.textContent=events?'传统二维教学 · 暂停地质事件后可查看源几何':'传统二维正演 · 量板法 / 多边形截面法 ↗';
  traditionalToggle.disabled=events;
  traditionalPanel.hidden=!traditionalOpen||state.dimension!==2||events;
  traditionalToggle.setAttribute('aria-expanded',String(!traditionalPanel.hidden));
  traditional.sync();
}
traditionalToggle.onclick = () => {
  if (!traditionalPanel.hidden) {
    traditionalOpen = false;
    syncTraditional();
    return;
  }
  traditionalOpen = true;
  if (state.dimension !== 2) section.querySelector('[data-fw-dimension="2"]').click();
  syncTraditional();
  traditionalPanel.scrollIntoView({ block: 'start' });
};
$('tradClose').onclick = () => {
  traditionalOpen = false;
  syncTraditional();
  traditionalToggle.focus();
};
$('fwBackground').closest('label').classList.add('fw-full');$('fwBackground').closest('label').removeAttribute('hidden');section.querySelector('.fw-settings .fw-fields').prepend($('fwBackground').closest('label'));
function notify(t){$('fwNotice').textContent=t;}
function num(id){const v=$(id).value.trim();if(!v||!Number.isFinite(Number(v)))throw Error('请填写有效数值：'+id);return Number(v);}
function remember(){history.push(copy(state));if(history.length>60)history.shift();future=[];}
function commit(next,message='模型已更新。'){try{P.linkProperties(next);P.validate(next);if(P.hasDeformation(next))P.resolvedOutlines(next,true);syncContactBeds(next);remember();state=next;selected=Math.max(0,Math.min(selected,state.bodies.length-1));persist();sync();invalidate();notify(message);return true;}catch(e){notify(e.message);return false;}}
function persist(){
  try{
    localStorage.setItem('gravity-forward-v1',JSON.stringify(state));
    localStorage.setItem('gravity-forward-dimensions',JSON.stringify([...parked]));
  }catch{}
}
function invalidate(){revision++;if(worker){worker.terminate();worker=null;}clearTimeout(timer);$('fwProgress').hidden=true;$('fwStatus').textContent='模型已变更 · 结果待更新';$('fwStatus').className='fw-stale';resultStale();render();if($('fwAuto').checked)timer=setTimeout(calculate,220);}
const datButtons=section.querySelectorAll('[data-profile-dat]');
function resultStale(){
  const stale=!result||JSON.stringify(result.settings)!==JSON.stringify(state);
  for(const id of ['fwPNG','fwPairPNG','fwCSV','fwMapCSV','fwMatlab','fwContinue','fwContinueMap','fwInvertMap'])$(id).disabled=stale;
  for(const button of datButtons)button.disabled=stale;
  $('fwInvertProfile').disabled=stale||result.profile.length<9||result.profile.length>2001;}
const editorDensityHint='正值为高密度，负值为低密度。';

function syncEditorDensity() {
  const b=state.bodies[selected],input=$('fwDeltaRhoEditor');
  $('fwEditorDensity').hidden=!drawing&&!b;
  $('fwApplyDeltaRho').hidden=drawing;
  $('fwEditorDensityTarget').textContent=drawing?'新多边形完成时使用':b?.name||'';
  input.min=-state.background;
  input.max=+(10-state.background).toPrecision(14);
  if(!drawing)input.value=b?+(b.rho-state.background).toPrecision(14):'';
  $('fwEditorDensityHelp').textContent=editorDensityHint;
}

function readEditorDensity() {
  const value=$('fwDeltaRhoEditor').value.trim(),contrast=Number(value);
  if(!value||!Number.isFinite(contrast))throw Error('请输入有效的密度差。');
  const rho=+(state.background+contrast).toPrecision(14);
  if(rho<0||rho>10)throw Error('当前背景下，Δρ 须在 '+(-state.background)+' 至 '+(+(10-state.background).toPrecision(14))+' g/cm³ 之间。');
  return rho;
}

function applyEditorDensity() {
  if(drawing||!state.bodies[selected])return;
  try {
    const n=copy(state);
    n.bodies[selected].rho=readEditorDensity();
    if(commit(n,'已更新选中体的密度差。'))$('fwEditorDensityHelp').textContent='已应用到 '+n.bodies[selected].name+'。';
  }catch(e){$('fwEditorDensityHelp').textContent=e.message;}
}

let magMode='dt';
const poleColor='#7746bc';
const magModes=section.querySelectorAll('[data-mag-mode]');
function poleNote(){
  const s=result?.settings||state,field=s.field||P.defaultField;
  const vertical=Math.abs(field.inclination)===90;
  const note=magMode==='dt'
    ?'磁倾角向下为正，磁偏角从正北向东为正。化极保持原模型、测点及场强不变。'
    :'化极按垂直感应磁化重算（I = 90°，D = 0°）。'+
      (vertical?'原场已垂直，两条曲线重合。':magMode==='compare'?'青色为原始 ΔT，紫色为化极结果。':'紫色为化极结果。')+
      (magMode==='compare'&&$('fwContributions').checked?'分体虚线对应原始场。':'');
  if($('fwPoleNote').textContent!==note)$('fwPoleNote').textContent=note;
}
for(const button of magModes)button.onclick=()=>{
  magMode=button.dataset.magMode;
  $('fwMagUnits').textContent=({dt:'ΔT',rtp:'RTP',compare:'ΔT / RTP'})[magMode]+' · nT';
  $('fwMagSwatch').style.background=magMode==='rtp'?'#b98aff':magMode==='compare'?'linear-gradient(90deg,#5ad8cf 50%,#b98aff 50%)':'';
  for(const item of magModes)item.setAttribute('aria-pressed',String(item===button));
  $('fwMagCurve').setAttribute('aria-label',({dt:'原始总场磁异常',rtp:'化极磁异常',compare:'化极前后磁异常对比'})[magMode]+'（nT）');
  if(cursorIndex!==null&&result)markCurveStation(cursorIndex);
  else drawCurve();
};
for(const [id,other] of [['fwCurveI','fwInclination'],['fwCurveD','fwDeclination']]){
  $(id).oninput=()=>{$(other).value=$(id).value;};
  $(other).addEventListener('input',()=>{$(id).value=$(other).value;});
  $(id).onkeydown=e=>{if(e.key==='Enter')$('fwApplyAngles').click();};
}
$('fwApplyAngles').onclick=()=>{
  if(!$('fwCurveI').reportValidity()||!$('fwCurveD').reportValidity())return;
  const n=copy(state);
  n.field={...(n.field||P.defaultField),inclination:num('fwCurveI'),declination:num('fwCurveD')};
  if(JSON.stringify(n)!==JSON.stringify(state))commit(n,'磁倾角和磁偏角已更新。');
};
function linearText(s){
  if(!s.linear)return '独立赋值';
  const {a,b}=s.linear;
  return '已联动 · ρ = '+a+'κ '+(b<0?'− ':'+ ')+Math.abs(b);
}
function syncLinear(){
  const rule=state.linear,rows=$('fwLinearRows');
  $('fwLinearBadge').textContent=linearText(state);
  $('fwLink').textContent=rule?'更新线性约束':'启用线性约束';
  $('fwUnlink').disabled=!rule;
  $('fwLinearA').value=rule?.a??5;
  $('fwLinearB').value=rule?.b??2.5;
  rows.replaceChildren();
  rows.closest('table').hidden=!rule;
  const note=$('fwLinearNote');
  if(!rule){
    $('fwKeep').value=state.bodies.some(b=>b.chi===undefined)?'rho':'chi';
    note.textContent='应用后将换算全部地质体，包括已停用的体。解除约束保留换算值，撤销可回到上一步。';
    return;
  }
  const k0=P.backgroundKappa(state);
  const fmt=x=>String(+x.toPrecision(8));
  note.textContent='κ₀ = (ρ₀ − b) / a = '+fmt(k0)+' SI。修改密度或磁化率差并应用，另一项会同步更新。解除约束保留当前数值。';
  if(k0 < -1e-4 || state.bodies.some(b=>k0+b.chi < -1e-4))
    note.textContent+=' 推算的绝对磁化率有较大负值，请核对背景和系数。';
  for(const body of [{name:'背景',rho:state.background,chi:0},...state.bodies]){
    const row=rows.insertRow();
    row.insertCell().textContent=body.name;
    for(const v of [k0+body.chi,body.rho,body.chi,body.rho-state.background])row.insertCell().textContent=fmt(Math.abs(v)<1e-15?0:v);
  }
}
$('fwLink').onclick=()=>{
  try{
    const n=copy(state);
    n.linear={a:num('fwLinearA'),b:num('fwLinearB')};
    P.linkProperties(n,$('fwKeep').value);
    if(!commit(n,'所有地质体已按同一组系数联动。'))$('fwLinearNote').textContent=$('fwNotice').textContent;
  }catch(e){$('fwLinearNote').textContent=e.message;}
};
$('fwUnlink').onclick=()=>{
  const n=copy(state);delete n.linear;
  commit(n,'已解除线性约束，保留当前物性。');
};
function syncMagnetic(){
  syncLinear();
  const body=state.bodies[selected],field=state.field||P.defaultField;
  const list=$('fwMagBody');
  list.replaceChildren(...state.bodies.map((b,i)=>new Option(b.name,String(i))));
  list.selectedIndex=body?selected:-1;
  list.disabled=$('fwChi').disabled=!body;
  $('fwChi').value=body?P.susceptibility(body):'';
  $('fwStrength').value=field.strength;
  $('fwCurveI').value=$('fwInclination').value=field.inclination;
  $('fwCurveD').value=$('fwDeclination').value=field.declination;
  const defaults=state.bodies.filter(b=>b.chi===undefined).length;
  $('fwMagNote').textContent=(state.linear?'密度与磁化率差已联动。':state.displayWest?'六体示例按磁化率差 Δχ（SI）赋值，密度差与磁化率差可独立修改。':'')+(defaults?defaults+' 个体使用示例 Δχ = 0.01 SI。':'')+
    (state.field?'':'地磁场为示例值。')+
    (state.linear?'Δχ 设为 0 时，该体的重力和磁异常均为零。':'Δχ 只作用于所选体，设为 0 可去掉该体磁异常。')+
    'F、I、D 作用于全模型，I 向下为正，D 由北向东为正。';
}
$('fwMagBody').onchange=()=>{selected=$('fwMagBody').selectedIndex;sync();render();};
function applyMagnetic(){
  try{
    const n=copy(state);
    if(n.bodies[selected])n.bodies[selected].chi=num('fwChi');
    n.field={strength:num('fwStrength'),inclination:num('fwInclination'),declination:num('fwDeclination')};
    P.linkProperties(n,'chi');
    P.validate(n);
    if(JSON.stringify(n)!==JSON.stringify(state))commit(n,'磁性参数已更新。');
  }catch(e){$('fwMagNote').textContent=e.message;}
}
$('fwApplyMag').onclick=applyMagnetic;
function sync(){
syncMagnetic();
const west=state.dimension===2&&state.displayWest===true;
if(section.dataset.west!==String(west)){
  section.dataset.west=String(west);
  $('fwCurveAxis').value=west?'west':'x';
  $('fwContributions').checked=!west;
  curveView=null;
}

section.dataset.dimension=state.dimension;
const hasTerrain=Boolean(state.terrain),hasSurvey=Boolean(state.terrain||state.stations),range=P.sectionRange(state),free=state.dimension===2&&(hasSurvey||state.clipGround||state.domain.xMin!==undefined);
section.dataset.terrain=String(hasSurvey);

$('fwDepthLabel').textContent=hasTerrain?'模型底界 z / m':'深度范围 / m';
$('fwHeightLabel').textContent=hasSurvey?'测点上移高度 / m':'观测离地高度 / m';
$('fwDepth').min=hasTerrain?Math.max(...state.terrain.points.map(p=>p[1]))+1:free?1:100;
$('fwDepth').max=free?40000:20000;
$('fwWidth').min=free?1:100;
$('fwOverlap').disabled=state.method==='legacy';
$('fwBodyUp').disabled=selected<=0;
$('fwBodyDown').disabled=selected<0||selected>=state.bodies.length-1;
$('fwSectionObs').hidden=!hasSurvey;
if(hasTerrain){
  const points=state.terrain.points,z=points.map(p=>p[1]);
  $('fwTerrainInfo').textContent=state.terrain.name+' · '+points.length+' 个地表节点 · 地表高程 '+(-Math.max(...z)).toFixed(3)+' 至 '+(-Math.min(...z)).toFixed(3)+' m';
}else $('fwTerrainInfo').textContent='第 1 列 x，第 2 列 z，均为米，z 向下为正。导入后逐点计算。';
syncContactForm(range);
const windowKey=range.x0+'-'+range.x1;
if($('fwLayerX1').dataset.range!==windowKey){
  $('fwLayerX1').dataset.range=windowKey;
  $('fwLayerX1').value=range.x0;
  $('fwLayerX2').value=range.x1;
  const shallow=Math.max(0,...(state.terrain?.points.map(p=>p[1])||[]));
  const center=(range.x0+range.x1)/2,step=(range.y1-shallow)/5;
  if(!state.horizonConfig)$('fwHorizonText').value=[1,3].map(i=>[[range.x0,shallow+i*step],[center,shallow+(i+.3)*step],[range.x1,shallow+(i-.2)*step]].map(p=>p.join(', ')).join(' | ')).join('\n');
}
const horizonKey=JSON.stringify(state.horizonConfig||null);
if($('fwHorizonText').dataset.config!==horizonKey){
  $('fwHorizonText').dataset.config=horizonKey;
  if(state.horizonConfig){
    $('fwHorizonText').value=state.horizonConfig.interfaces.map(line=>line.map(p=>p.join(', ')).join(' | ')).join('\n');
    $('fwHorizonBeds').value=state.horizonConfig.beds.map(b=>b.name+', '+b.contrast).join('\n');
  }
}
document.querySelectorAll('[data-fw-dimension]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.fwDimension===state.dimension)));$('fwBodyCount').textContent=state.bodies.length+' / 20';$('fwAdd').disabled=state.bodies.length>=20;
$('fwBodyList').replaceChildren(...state.bodies.map((b,i)=>{const row=document.createElement('div');row.className='fw-body-row'+(i===selected?' fw-selected':'');const check=document.createElement('input');check.type='checkbox';check.checked=b.enabled;check.setAttribute('aria-label','启用 '+b.name);check.onchange=()=>{const n=copy(state);n.bodies[i].enabled=check.checked;commit(n);};const btn=document.createElement('button');btn.textContent=b.name;btn.style.borderLeft='3px solid '+densityColor(b.rho);btn.onclick=()=>{selected=i;sync();render();};const rho=document.createElement('small');rho.textContent=b.rho.toFixed(2);row.append(check,btn,rho);return row;}));
const b=state.bodies[selected];$('fwBodyForm').hidden=!b;if(b){for(const [id,key]of [['fwName','name'],['fwRho','rho'],['fwY','y'],['fwSy','sy'],['fwYaw','yaw']])$(id).value=b[key];const [x0,x1,z0,z1]=P.bounds(b);for(const [id,v]of [['fwX',(x0+x1)/2],['fwZ',(z0+z1)/2],['fwSx',x1-x0],['fwSz',z1-z0]])$(id).value=+v.toFixed(3);$('fwContrast').textContent='Δρ = '+(b.rho-state.background).toFixed(3)+' g/cm³ · '+((b.rho-state.background)*1000).toFixed(0)+' kg/m³';$('fwVertices').value=P.outline(b).map(p=>p.join(', ')).join('\n');$('fwVertices').closest('details').hidden=b.kind!=='polygon';$('fwSz').disabled=b.kind==='sphere';$('fwSy').disabled=b.kind==='sphere';$('fwYaw').disabled=b.kind==='sphere';}
syncEditorDensity();
for(const [id,v]of [['fwLeftX',range.x0],['fwBackground',state.background],['fwWidth',state.domain.width],['fwNorth',state.domain.north],['fwDepth',state.domain.depth],['fwHeight',state.obsHeight],['fwMethod',state.method],['fwOverlap',state.overlap||'add'],['fwCell',state.cell],['fwResolution',state.resolution],['fwGrid',state.nx],['fwNoise',state.noise],['fwSeed',state.seed],['fwX1',state.profile.x1],['fwY1',state.profile.y1],['fwX2',state.profile.x2],['fwY2',state.profile.y2],['fwNProfile',state.profile.n]])$(id).value=v;
$('fwSliceY').max=$('fwSlicePlane').value==='xy'?state.domain.depth:$('fwSlicePlane').value==='yz'?state.domain.width:state.domain.north;if(+$('fwSliceY').value>state.domain.north)$('fwSliceY').value=state.domain.north/2;$('fwSliceYOut').textContent=$('fwSliceY').value+' m';$('fwUndo').disabled=!history.length;$('fwRedo').disabled=!future.length;$('fwEditorTitle').textContent=state.dimension===3?'局部 X–Z 模型草图':'二维地下模型 · X–Z';$('fwDensityScale').textContent=(state.background-1).toFixed(1)+' — '+(state.background+1).toFixed(1)+' g/cm³';
$('fwMethodNote').textContent=state.dimension===3?'有限长度三维体 · 多边形沿 y 拉伸 · 重叠密度差相加':state.method==='legacy'?'原 MATLAB 单位厚度点核 · 后体覆盖前体 · G=6.67×10⁻¹¹':'标准二维边界积分 · y 方向无限延伸 · '+(state.overlap==='replace'?'后列地质体覆盖':'重叠密度差相加');
if(hasSurvey){$('fwMethodNote').textContent+=' · '+P.profileStations(state).length+' 个实际测点';$('fwDensityScale').textContent='Δρ / g/cm³ · 蓝色为负，红色为正';}
if(state.events?.some(e=>e.enabled))$('fwMethodNote').textContent+=' · 使用事件后几何';
sectionTools.sync();
syncMainSliders();
jointStudio?.render();
}
async function calculate(){clearTimeout(timer);const rev=++revision,s=copy(state);if(worker)worker.terminate();$('fwStatus').textContent='正在正演…';$('fwStatus').className='';$('fwProgress').hidden=false;$('fwProgress').value=0;
const finish=r=>{if(rev!==revision)return;result=r;$('fwCurveReadout').textContent='悬停任一曲线或拖动滑块，同时查看重力、原始磁异常和化极读数。';$('fwResultStation').max=r.profile.length-1;cursorIndex=cursorIndex===null?null:Math.min(cursorIndex,r.profile.length-1);$('fwResultStationNo').textContent=(cursorIndex===null?'':cursorIndex+1+' / ')+r.profile.length;worker?.terminate();worker=null;$('fwProgress').hidden=true;$('fwStatus').textContent='计算完成 · '+r.cells+' 个计算单元 · '+(r.elapsed/1000).toFixed(2)+' s';$('fwStats').textContent=r.method;$('fwStatus').className='';curveView=null;mapView=null;resultStale();render();if(cursorIndex!==null)markCurveStation(cursorIndex);};
const fail=e=>{if(rev!==revision)return;worker?.terminate();worker=null;$('fwProgress').hidden=true;$('fwStatus').textContent='计算未完成 · '+e.message;$('fwStatus').className='fw-stale';notify(e.message);};
const fallback=()=>P.compute(s,p=>{if(rev===revision)$('fwProgress').value=p;},()=>rev!==revision).then(finish).catch(fail);
try{P.validate(s);worker=new Worker('forward-worker.js');worker.onmessage=e=>{if(rev!==revision)return;if(e.data.error)fail(Error(e.data.error));else if(e.data.result)finish(e.data.result);else $('fwProgress').value=e.data.progress;};worker.onerror=e=>{e.preventDefault();worker?.terminate();worker=null;if(rev===revision)fallback();};worker.postMessage(s);}catch(e){if(e.name==='SecurityError'||!worker)fallback();else fail(e);}}
function readBodyModel(){
  const n=copy(state),b=n.bodies[selected];
  if(!b)return null;
  b.name=$('fwName').value||'未命名异常体';
  b.rho=num('fwRho');
  n.background=num('fwBackground');
  const [x0,x1,z0,z1]=P.bounds(b),cx=(x0+x1)/2,cz=(z0+z1)/2;
  const exact=(id,original)=>{
    const value=num(id);
    return value===+original.toFixed(3)?original:value;
  };
  const x=exact('fwX',cx),z=exact('fwZ',cz),sx=exact('fwSx',x1-x0);
  const sz=b.kind==='sphere'?sx:exact('fwSz',z1-z0);
  if(b.kind==='polygon'&&(x!==cx||z!==cz||sx!==x1-x0||sz!==z1-z0))b.points=b.points.map(p=>[x+(p[0]-cx)*sx/(x1-x0),z+(p[1]-cz)*sz/(z1-z0)]);
  Object.assign(b,{x,z,sx,sz,y:num('fwY'),sy:b.kind==='sphere'?sx:num('fwSy'),yaw:num('fwYaw')});
  return n;
}
function applyBody(){
  try{const model=readBodyModel();if(model)commit(model);}
  catch(e){notify(e.message);}
}
function readSettingsModel(){
  const n=copy(state);
  n.domain={...n.domain,width:num('fwWidth'),north:num('fwNorth'),depth:num('fwDepth')};
  if(n.dimension===2){
    n.domain.xMin=num('fwLeftX');
    const limit=P.sectionRange(n);
    if(n.terrain?.mode&&n.stations&&(n.domain.xMin!==state.domain.xMin||n.domain.width!==state.domain.width)){
      const plan=T.planGround(state);
      plan.left=limit.x0;plan.right=limit.x1;
      n.terrain.points=T.groundLine(n.stations,plan);
    }
    if(!n.terrain&&!n.stations&&[n.profile.x1,n.profile.x2].some(x=>x<limit.x0||x>limit.x1)){
      n.stations=P.profileStations(state).map(({x,z})=>[x,z+state.obsHeight]);
    }
    n.overlap=$('fwOverlap').value;
  }
  for(const [id,key] of [['fwHeight','obsHeight'],['fwCell','cell'],['fwResolution','resolution'],['fwNoise','noise'],['fwSeed','seed']])n[key]=num(id);
  n.method=$('fwMethod').value;
  if(n.method!=='standard')delete n.reliefDatum;
  n.nx=n.ny=num('fwGrid');
  return n;
}
function applySettings(){
  try{commit(readSettingsModel(),'观测和模型范围已更新。');}
  catch(e){notify(e.message);}
}
function readProfileModel(){
  const n=copy(state);
  n.profile={x1:num('fwX1'),y1:num('fwY1'),x2:num('fwX2'),y2:num('fwY2'),n:num('fwNProfile')};
  if(n.dimension===2)n.profile.y2=n.profile.y1;
  return n;
}
function applyProfile(){
  try{commit(readProfileModel(),'测线已更新。');}
  catch(e){notify(e.message);}
}
let formPreviewFrame=0;
function previewForm(read){
  cancelAnimationFrame(formPreviewFrame);
  formPreviewFrame=requestAnimationFrame(()=>{
    formPreviewFrame=0;
    const saved=state;
    try{
      const model=read();
      if(!model)return;
      P.linkProperties(model);
      P.validate(model);
      state=model;
      drawEditor();drawScene();drawSlice();drawMap();
    }catch(e){notify(e.message);}
    finally{state=saved;}
  });
}
function settleForm(apply){
  cancelAnimationFrame(formPreviewFrame);
  formPreviewFrame=0;
  apply();
  render();
}
function addBody(kind,points,rho=3.1){const n=copy(state),w=n.domain.width,d=n.domain.depth,h=n.domain.north,b={id:'body-'+Date.now(),name:points?'手绘地质体':'异常体 '+(n.bodies.length+1),kind,rho,enabled:true,x:P.sectionRange(n).x0+w/2,y:h/2,z:d*.45,sx:Math.min(w*.24,d*.4),sy:Math.min(h*.3,d*.4),sz:d*.4,yaw:0,points:points||[[.35,.2],[.6,.25],[.55,.65],[.3,.6]].map(([x,z])=>[P.sectionRange(n).x0+x*w,z*d])};if(n.terrain&&!points){
  const range=P.sectionRange(n),width=range.x1-range.x0,ground=n.terrain.points;
  const x0=range.x0+width*.38,x1=range.x0+width*.62;
  const roof=Math.max(P.groundAt(ground,x0),P.groundAt(ground,x1),
    ...ground.filter(p=>p[0]>x0&&p[0]<x1).map(p=>p[1]));
  const room=range.y1-roof;
  const top=roof+Math.max(1,room*.24),bottom=roof+room*.76;
  b.x=(x0+x1)/2;b.z=(top+bottom)/2;b.sx=x1-x0;b.sz=bottom-top;
  b.points=[[x0,top],[x1,top],[x1-b.sx*.14,bottom],[x0,bottom]];
  if(kind==='sphere')b.sx=b.sz=Math.min(b.sx,b.sz);
}
if(kind==='sphere')b.sy=b.sz=b.sx;n.bodies.push(b);if(commit(n,'已添加，可在图中拖动或输入参数。')){selected=n.bodies.length-1;sync();render();return true;}return false;}
function undo(redo=false){const from=redo?future:history,to=redo?history:future;if(!from.length)return;to.push(copy(state));state=from.pop();selected=Math.max(0,Math.min(selected,state.bodies.length-1));persist();sync();invalidate();notify(redo?'已重做。':'已撤销。');}
function fit(canvas,wOverride,hOverride){
  const {ctx:c,w,h}=LabCanvas(canvas,{
    width:wOverride||Number(canvas.dataset.exportWidth),
    height:hOverride||Number(canvas.dataset.exportHeight),
    minWidth:260,minHeight:200,scale:wOverride?1:Number(canvas.dataset.exportScale)
  });
  return {c,w,h};
}
function densityColor(rho,alpha=1){const t=Math.max(-1,Math.min(1,rho-state.background)),a=Math.abs(t),mid=[241,242,234],end=t<0?[39,112,175]:[183,49,62],rgb=mid.map((v,i)=>Math.round(v+(end[i]-v)*a));return `rgba(${rgb.join(',')},${alpha})`;}
function fieldColor(value,limit){const t=Math.max(-1,Math.min(1,value/(limit||1))),mid=[250,249,244],end=t<0?[39,108,171]:[181,39,60],a=Math.abs(t)**.75;return `rgb(${mid.map((v,i)=>Math.round(v+(end[i]-v)*a)).join(',')})`;}
function format(v){return Math.abs(v)>=10000||Math.abs(v)>0&&Math.abs(v)<.001?v.toExponential(1):+v.toFixed(Math.abs(v)<1?4:1);}
function tickValues(lo,hi,target){
  const step=(hi-lo)/target;
  const power=10**Math.floor(Math.log10(step));
  const size=power*[1,2,2.5,5,10].find(v=>v>=step/power-1e-10);
  const from=Math.ceil(lo/size-1e-9),to=Math.floor(hi/size+1e-9);
  return Array.from({length:Math.max(0,to-from+1)},(_,i)=>+((from+i)*size).toPrecision(10));
}
function axes(canvas,range,yDown=false,reverse=false,withScale=false){
  const {c,w,h:height}=fit(canvas),h=height-(withScale?42:0),left=74,top=29,pw=w-left-22,ph=h-top-47;
  const {x0,x1,y0,y1}=range;
  const X=x=>left+(reverse?x1-x:x-x0)/(x1-x0)*pw;
  const Y=y=>top+(yDown?y-y0:y1-y)/(y1-y0)*ph;
  const inv=(px,py)=>[reverse?x1-(px-left)/pw*(x1-x0):x0+(px-left)/pw*(x1-x0),
    yDown?y0+(py-top)/ph*(y1-y0):y1-(py-top)/ph*(y1-y0)];
  c.fillStyle='#fff';c.fillRect(0,0,w,height);
  c.font='11px Consolas,Microsoft YaHei';c.strokeStyle='#e1e6e7';c.fillStyle='#586574';
  const profile=canvas.closest('.fw-channel')||canvas.id==='fwEditor';
  const ticks=(lo,hi,n)=>profile?tickValues(lo,hi,n):Array.from({length:5},(_,i)=>lo+i*(hi-lo)/4);
  c.textAlign='center';
  for(const x of ticks(x0,x1,Math.max(4,Math.min(10,Math.floor(pw/46))))){
    c.beginPath();c.moveTo(X(x),top);c.lineTo(X(x),top+ph);c.stroke();
    c.fillText(format(x),X(x),top+ph+18);
  }
  c.textAlign='right';
  for(const y of ticks(y0,y1,Math.max(5,Math.min(9,Math.floor(ph/24))))){
    c.beginPath();c.moveTo(left,Y(y));c.lineTo(left+pw,Y(y));c.stroke();
    c.fillText(format(y),left-8,Y(y)+4);
  }
  c.strokeStyle='#75808c';c.strokeRect(left,top,pw,ph);c.textAlign='left';
  return {c,w,h,left,top,pw,ph,X,Y,inv,range,reverse};
}
function labels(a,x,y,title){const {c,w,h}=a;c.fillStyle='#3d4a59';c.font='11px Microsoft YaHei';c.textAlign='center';c.fillText(x,w/2,h-8);c.save();c.translate(14,h/2);c.rotate(-Math.PI/2);c.fillText(y,0,0);c.restore();c.textAlign='left';if(title)c.fillText(title,a.left,17);}
function path(c,p,X,Y){c.beginPath();p.forEach((v,i)=>i?c.lineTo(X(v[0]),Y(v[1])):c.moveTo(X(v[0]),Y(v[1])));c.closePath();}
function sectionStations() {
  const draft=sectionTools.draftPoints('stations');
  return draft?draft.map(([x,z])=>({x,z:z-state.obsHeight})):P.profileStations(state);
}

function displayRange(stations) {
  const range=P.sectionRange(state);
  if(state.dimension===3)return range;
  const ground=sectionTools.draftPoints('surface')||state.terrain?.points||[];
  const x=stations.map(p=>p.x),z=stations.map(p=>p.z);
  range.x0=Math.min(range.x0,...x);
  range.x1=Math.max(range.x1,...x);
  range.y0=Math.min(range.y0,...z,...ground.map(p=>p[1]));
  range.y1=Math.max(range.y1,...z);
  if(state.reliefDatum!==undefined)range.y0=Math.min(range.y0,state.reliefDatum);
  if(state.terrain||state.stations||sectionTools.mode()!=='body'||cursorIndex!==null)range.y0-=(range.y1-range.y0)*.05;
  return range;
}

function sectionLine(a,points,color,width=1.5,dash=[]) {
  const {c,X,Y}=a;
  c.beginPath();
  points.forEach(([x,z],i)=>i?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));
  c.strokeStyle=color;
  c.lineWidth=width;
  c.setLineDash(dash);
  c.stroke();
  c.setLineDash([]);
}

function sectionPoint(a,x,z,radius,fill,stroke) {
  const {c,X,Y}=a;
  c.beginPath();
  c.arc(X(x),Y(z),radius,0,Math.PI*2);
  c.fillStyle=fill;
  c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=1.5;c.stroke();}
}

function drawTerrain(a) {
  const {c,X,Y}=a,range=P.sectionRange(state);
  const draft=sectionTools.draftPoints('surface');
  const points=draft?[...draft].sort((a,b)=>a[0]-b[0]):
    state.terrain?.points||[[range.x0,0],[range.x1,0]];
  const left=[range.x0,points[0][1]],right=[range.x1,points.at(-1)[1]];
  path(c,[left,...points,right,[range.x1,range.y1],[range.x0,range.y1]],X,Y);
  c.fillStyle=a.scale?a.scale.color(0):'#f0eee6';
  c.fill();
  if(state.reliefDatum!==undefined){
    const z=state.reliefDatum;
    path(c,[...points,[points.at(-1)[0],z],[points[0][0],z]],X,Y);
    c.fillStyle='#df981439';c.fill('evenodd');
    sectionLine(a,[[points[0][0],z],[points.at(-1)[0],z]],'#b57012',1.5,[6,4]);
  }
  sectionLine(a,[left,...points,right],'#3c5343');
  if(state.stations&&!draft){
    const [lo,hi]=T.surveySpan(state.stations);
    for(const [x0,x1] of [[range.x0,lo],[hi,range.x1]])if(x1>x0){
      const segment=[[x0,P.groundAt(points,x0)],...points.filter(([x])=>x>x0&&x<x1),[x1,P.groundAt(points,x1)]];
      sectionLine(a,segment,'#ba7221',2,[5,3]);
    }
  }
}

function bodyPath(c,parts,X,Y){
  c.beginPath();
  for(const p of parts){
    p.forEach(([x,z],j)=>j?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));
    c.closePath();
  }
}

function drawSectionBody(a,b,i,parts,source,exporting) {
  if(!parts.length)return;
  const {c,X,Y}=a;
  const chosen=source&&i===selected&&!exporting;
  bodyPath(c,parts,X,Y);
  c.fillStyle=a.scale?a.scale.color(b.rho-state.background):densityColor(b.rho,.85);
  c.fill();
  if(parts.length===1){
    c.strokeStyle=chosen?'#111e2a':'#536978';
    c.lineWidth=chosen?2:1;
    c.stroke();
  }
  const [x0,x1,z0,z1]=P.bounds(b);
  if(state.dimension===3){
    c.fillStyle='#172938';c.font='11px Microsoft YaHei';c.textAlign='center';
    const x=X((x0+x1)/2),z=Y((z0+z1)/2);
    c.fillText(b.name,x,z-3);
    c.fillText('ρ '+b.rho.toFixed(2)+' · Δχ '+P.susceptibility(b),x,z+13);
  }
  if(chosen){
    if(b.kind==='polygon')for(const [px,pz] of b.points)sectionPoint(a,px,pz,5,'#fff','#196e9a');
    else for(const [px,pz] of [[x0,z0],[x1,z1]])sectionPoint(a,px,pz,5,'#fff','#a45a29');
  }
}

let sectionView=null,sectionPan=null,cursorIndex=null,mapLine=null,ignoreMapClick=false;
function scaledRange(r,[x,y],factor){
  return {x0:x+(r.x0-x)*factor,x1:x+(r.x1-x)*factor,y0:y+(r.y0-y)*factor,y1:y+(r.y1-y)*factor};
}
function zoomSection(factor,point){
  const a=editPlot;
  if(!a)return;
  const r=a.range,next=scaledRange(r,point||[(r.x0+r.x1)/2,(r.y0+r.y1)/2],factor);
  if(next.x1-next.x0<.1||next.x1-next.x0>150000||next.y1-next.y0<.1)return;
  sectionView=next;drawEditor();
}
function panSection(e,action){
  const c=$('fwEditor');
  if(action==='down'&&e.shiftKey&&e.button===0&&editPlot){
    sectionPan={frame:editPlot,start:screen(e,c)};
    c.setPointerCapture(e.pointerId);c.style.cursor='grabbing';return true;
  }
  if(!sectionPan)return false;
  if(action==='move'){
    const {frame:f,start}=sectionPan,[px,py]=screen(e,c),r=f.range;
    const dx=(f.reverse?-1:1)*(px-start[0])/f.pw*(r.x1-r.x0),dy=(py-start[1])/f.ph*(r.y1-r.y0);
    sectionView={x0:r.x0-dx,x1:r.x1-dx,y0:r.y0-dy,y1:r.y1-dy};drawEditor();
  }else if(action==='up'||action==='cancel'){sectionPan=null;c.style.cursor='';}
  return true;
}
function markCurveStation(index){
  if(!result?.profile.length)return;
  const i=Math.max(0,Math.min(result.profile.length-1,index)),v=result.profile[i],s=result.settings;
  cursorIndex=i;hover={kind:'curve',index:i};
  $('fwResultStation').value=i;
  $('fwResultStationNo').textContent=(i+1)+' / '+result.profile.length;
  const coordinate=s.dimension===2?'z='+Number(v.z.toFixed(5))+' m · 高程 '+Number((-v.z).toFixed(5))+' m':
    'y='+format(v.y)+' m';
  $('fwCurveReadout').textContent='x='+Number(v.x.toFixed(5))+' m · '+coordinate+' · g_z='+v.g.toFixed(6)+' mGal · ΔT='+v.dt.toFixed(3)+' nT · 化极 RTP='+v.rtp.toFixed(3)+' nT · '+
    (v.terrainGz===undefined?'':'地形 '+v.terrainGz.toFixed(5)+' · 地下 '+v.geology.toFixed(5)+' mGal · ')+
    v.by.map((g,j)=>s.bodies[j].name+' '+g.toFixed(5)+' mGal / '+(magMode==='rtp'?v.rtpBy:v.magBy)[j].toFixed(3)+' nT').join(' / ');
  drawCurve();drawEditor();drawMap();
}
function plotZoom(kind,factor,point){
  const a=kind==='map'?mapPlot:curvePlot;
  if(!a)return;
  if(kind==='map'&&$('fwMapStyle').value==='surface'){
    surfaceView.zoom=Math.max(.4,Math.min(4,surfaceView.zoom/factor));drawMap();return;
  }
  const r=a.range,n=scaledRange(r,point||[(r.x0+r.x1)/2,(r.y0+r.y1)/2],factor);
  if(n.x1-n.x0<.001||n.x1-n.x0>1e7||n.y1-n.y0<1e-10)return;
  if(kind==='map'){mapView=n;drawMap();}
  else{curveView=n;drawCurve();}
}

function drawEditor() {
  const canvas=$('fwEditor'),exporting=Boolean(canvas.dataset.exportWidth);
  const stations=state.dimension===2?sectionStations():[];
  const mode=sectionTools.mode(),effective=exporting||sectionTools.effective();
  const layerDraft=exporting?null:previewLayers();
  const eventPreview=exporting?null:sectionTools.presentation();
  const terrain=state.dimension===2&&(state.terrain||state.stations||state.clipGround||mode!=='body');
  const range=sectionTools.lockedRange()||layerGesture?.frame.range||(!exporting&&sectionView)||displayRange(stations);
  const a=axes(canvas,range,true,westward(state),state.dimension===2),{c}=a;
  editPlot=a;
  const title=state.dimension===3?'旋转前局部草图 · 尺寸与坐标可编辑':
    terrain?'绿线：地表 · 散点：观测站 · Δρ / g/cm³':
    '密度差 Δρ / (g/cm³)';
  labels(a,'水平坐标 x / m','z / m（向下为正）',title+
    (state.fault||effective&&state.events?.some(e=>e.enabled&&e.type==='fault')?' · 紫色虚线：断层':'')+(effective&&P.hasDeformation(state)?' · 计算几何':''));
  const geometry=eventPreview?(eventPreview.stage==='before'?eventPreview.beforeShapes:eventPreview.afterShapes):
    effective?P.resolvedOutlines(state,true):state.bodies.map(b=>b.enabled?[P.outline(b)]:[]);
  if(state.dimension===2){
    const bodies=layerDraft?layerDraft.n.bodies.filter(b=>b.enabled):state.bodies.filter((b,i)=>geometry[i].length);
    a.scale=materialScale(bodies.map(b=>b.rho-state.background),false);
    a.scale.legend(a);
  }
  c.save();c.beginPath();c.rect(a.left,a.top,a.pw,a.ph);c.clip();
  if(terrain)drawTerrain(a);
  if(layerDraft){
    for(const [i,b] of layerDraft.n.bodies.entries())if(b.enabled)drawSectionBody(a,b,i,[P.outline(b)],false,exporting);
    drawLayerGuides(a,layerDraft);
  }else state.bodies.forEach((b,i)=>drawSectionBody(a,b,i,geometry[i],!effective&&mode==='body',exporting));
  if(terrain){
    if(mode==='surface'&&!exporting){
      const points=sectionTools.draftPoints('surface')||state.terrain?.points||[[P.sectionRange(state).x0,0],[P.sectionRange(state).x1,0]];
      for(const [i,[x,z]] of points.entries())sectionPoint(a,x,z,i===sectionTools.selectedPoint()?6:4.2,'#fff','#337766');
    }
    const editing=mode==='stations'&&!exporting;
    for(const [i,{x,z}] of stations.entries())sectionPoint(a,x,z,editing?(i===sectionTools.selectedPoint()?6:3.8):stations.length>250?1.3:2.1,editing?'#fff':'#213e4a',editing?'#216495':null);
    if(!exporting){
      const proposed=sectionTools.stationDraft();
      if(proposed)for(const [x,z] of proposed)sectionPoint(a,x,z-state.obsHeight,2.4,'#dc9c53');
    }
  }
  if(!exporting&&state.dimension===2){
    const station=result?.profile[cursorIndex];
    if(station)sectionPoint(a,station.x,station.z,6,'#fff','#b83d4b');
  }
  if(eventPreview?.stage==='overlay'){
    eventPreview.beforeShapes.forEach((parts,i)=>{
      if(JSON.stringify(parts)===JSON.stringify(eventPreview.afterShapes[i]))return;
      for(const poly of window.ForwardGeology.contours(parts))sectionLine(a,[...poly,poly[0]],'#526172a1',1.25,[4,4]);
    });
  }
  if(state.fault)sectionLine(a,state.fault.trace,'#352341',2.2,[6,3]);
  const pendingFault=sectionTools.faultDraft();
  if(pendingFault&&!exporting){
    if(pendingFault.length===2)sectionLine(a,pendingFault,'#b16d33',1.8,[4,3]);
    for(const [x,z] of pendingFault)sectionPoint(a,x,z,4,'#fff','#b16d33');
  }
  if(eventPreview)window.ForwardEventView.draw(eventPreview.event,a,eventPreview.stage,eventPreview.active);
  if(effective&&!eventPreview){
    for(const event of state.events||[]){
      if(event.enabled&&event.type==='fault')sectionLine(a,window.ForwardGeology.lineOfFault(event,range),'#352341',2.2,[6,3]);
      if(event.enabled&&event.type==='erosion')sectionLine(a,event.points,'#8c652c',1.4,[4,3]);
    }
  }
  if(drawing&&!exporting){
    if(draft.length>=3){
      try{path(c,draft,a.X,a.Y);c.fillStyle=densityColor(readEditorDensity(),.45);c.fill();}catch{}
    }
    if(draft.length)sectionLine(a,[...draft,draft[0]],'#d35c37',1.5,[5,4]);
    for(const [x,z] of draft)sectionPoint(a,x,z,4,'#d35c37');
  }
  c.restore();
}
function mesh(b){const list=[],local=(x,y,z)=>{const [x0,x1]=P.bounds(b),cx=(x0+x1)/2,r=b.yaw*Math.PI/180;return [cx+(x-cx)*Math.cos(r)-(y-b.y)*Math.sin(r),b.y+(x-cx)*Math.sin(r)+(y-b.y)*Math.cos(r),z];};
if(['polygon','box','cylinder'].includes(b.kind)){if(b.kind!=='cylinder'){const q=P.outline(b),lo=q.map(v=>local(v[0],b.y-b.sy/2,v[1])),hi=q.map(v=>local(v[0],b.y+b.sy/2,v[1]));list.push(lo,hi);q.forEach((_,i)=>{const j=(i+1)%q.length;list.push([lo[i],lo[j],hi[j],hi[i]]);});return list;}const p=Array.from({length:32},(_,i)=>[b.x+b.sx/2*Math.cos(i*2*Math.PI/32),b.y+b.sy/2*Math.sin(i*2*Math.PI/32)]),lo=p.map(v=>local(v[0],v[1],b.z-b.sz/2)),hi=p.map(v=>local(v[0],v[1],b.z+b.sz/2));list.push(lo,hi);p.forEach((_,i)=>list.push([lo[i],lo[(i+1)%p.length],hi[(i+1)%p.length],hi[i]]));return list;}
const n=16,point=(u,v)=>local(b.x+b.sx/2*Math.cos(u)*Math.cos(v),b.y+b.sy/2*Math.sin(u)*Math.cos(v),b.z+b.sz/2*Math.sin(v));for(let j=0;j<10;j++)for(let i=0;i<n;i++)list.push([point(i*2*Math.PI/n,-Math.PI/2+j*Math.PI/10),point((i+1)*2*Math.PI/n,-Math.PI/2+j*Math.PI/10),point((i+1)*2*Math.PI/n,-Math.PI/2+(j+1)*Math.PI/10),point(i*2*Math.PI/n,-Math.PI/2+(j+1)*Math.PI/10)]);return list;}
function sceneOrigin(){if(new URLSearchParams(location.search).has('comparison'))return {x:2000,y:2000};return new URLSearchParams(location.search).has('experiment')&&window.RegularBodies?window.RegularBodies.origin:{x:0,y:0};}
function projector(w,h){const b=state.bodies[selected],origin=sceneOrigin(),frame=sceneFocus&&b?GravitySpatial.frameFor(b,P,origin):{xMin:0,xMax:state.domain.width,yMin:0,yMax:state.domain.north,zMax:state.domain.depth};lastSceneCamera=GravitySpatial.camera(frame,{x:52,y:30,width:w-100,height:h-90},{yaw:view.yaw,pitch:view.pitch,exaggeration:+$('fwExaggeration').value,zoom:view.zoom,panX:view.panX,panY:view.panY});return lastSceneCamera.project;}
function drawScene(){
 if(state.dimension!==3)return;syncCameraSliders();const {c,w,h}=fit($('fwScene')),project=projector(w,h),refs=$('fwSceneRefs').checked,origin=sceneOrigin(),f=lastSceneCamera.frame;c.fillStyle='#0c1924';c.fillRect(0,0,w,h);faces=[];
 const line=(pts,color,width=1,dash=[])=>{c.beginPath();pts.forEach((p,i)=>{const v=project(p);i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1]);});c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);};
 const arrow2=(a,b,color,label)=>{if(Math.hypot(b[0]-a[0],b[1]-a[1])<.5){c.beginPath();c.arc(a[0],a[1],3,0,7);c.strokeStyle=color;c.stroke();if(label){c.fillStyle=color;c.font='10px Microsoft YaHei';c.fillText(label+' ⊗',a[0]+5,a[1]+3);}return;}const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.moveTo(b[0]-6*Math.cos(angle-.4),b[1]-6*Math.sin(angle-.4));c.lineTo(...b);c.lineTo(b[0]-6*Math.cos(angle+.4),b[1]-6*Math.sin(angle+.4));c.strokeStyle=color;c.lineWidth=1.5;c.stroke();if(label){c.fillStyle=color;c.font='11px Microsoft YaHei';c.fillText(label,b[0]+5,b[1]+3);}};
 const label=(p,t,color='#b6cbd5',dx=5,dy=4)=>{const v=project(p);c.fillStyle=color;c.font='10px Consolas,Microsoft YaHei';c.fillText(t,v[0]+dx,v[1]+dy);};
 const {xMin:a,xMax:b,yMin:d,yMax:e,zMax:z}=f;
 const ground=[[a,d,0],[b,d,0],[b,e,0],[a,e,0]];path(c,ground.map(project),v=>v,v=>v);c.fillStyle='#5b96a015';c.fill();c.strokeStyle='#7ea4b080';c.stroke();
 for(let i=0;i<=4;i++){line([[a+(b-a)*i/4,d,0],[a+(b-a)*i/4,e,0]],'#719aa33a');line([[a,d+(e-d)*i/4,0],[b,d+(e-d)*i/4,0]],'#719aa33a');}
 if(refs){for(const [x,y]of [[a,d],[b,d],[b,e],[a,e]])line([[x,y,0],[x,y,z]],'#91b3bc55',1,[4,4]);line([[a,d,z],[b,d,z],[b,e,z],[a,e,z],[a,d,z]],'#91b3bc55',1,[4,4]);}
 const modelMeshes=state.bodies.map(mesh);state.bodies.forEach((body,index)=>{if(!body.enabled)return;if(refs){const foot=GravitySpatial.hull(modelMeshes[index].flat());line([...foot,foot[0]].map(p=>[p[0],p[1],0]),index===selected?'#b5d3deaa':'#7ca4b066',1,[4,3]);}modelMeshes[index].forEach(poly=>{const p=poly.map(project);faces.push({p,index,depth:p.reduce((s,v)=>s+v[2],0)/p.length});});});
 faces.sort((a,b)=>b.depth-a.depth);const alpha=+$('fwOpacity').value,wire=$('fwWire').checked;for(const face of faces){const body=state.bodies[face.index];path(c,face.p,v=>v,v=>v);c.fillStyle=densityColor(body.rho,alpha);if(!wire)c.fill();c.strokeStyle=face.index===selected?'#e7f4ff9c':'#1e4b5e66';c.lineWidth=face.index===selected?.85:.5;c.stroke();}
 const profile=state.profile,dx=profile.x2-profile.x1,dy=profile.y2-profile.y1;let t0=0,t1=1,visible=true;for(const [start,delta,lo,hi]of [[profile.x1,dx,a,b],[profile.y1,dy,d,e]]){if(Math.abs(delta)<1e-12){if(start<lo||start>hi)visible=false;}else{const ts=[(lo-start)/delta,(hi-start)/delta].sort((u,v)=>u-v);t0=Math.max(t0,ts[0]);t1=Math.min(t1,ts[1]);}}if(visible&&t1>=t0)line([[profile.x1+t0*dx,profile.y1+t0*dy,-state.obsHeight],[profile.x1+t1*dx,profile.y1+t1*dy,-state.obsHeight]],'#ff777c',2.1);
 if(refs){const body=state.bodies[selected];if(body?.enabled){const q=P.bounds(body),cx=(q[0]+q[1])/2,r=body.yaw*Math.PI/180,p=P.outline(body),section=p.map(v=>[cx+(v[0]-cx)*Math.cos(r),body.y+(v[0]-cx)*Math.sin(r),v[1]]);line([...section,section[0]],'#edba69',1.7);line([[cx,body.y,0],[cx,body.y,q[2]]],'#a4cbd9a0',1,[3,3]);}
 arrow2(project([a,d,0]).slice(0,2),project([b,d,0]).slice(0,2),'#ed7f83','x 东');arrow2(project([a,d,0]).slice(0,2),project([a,e,0]).slice(0,2),'#80b9ec','y 北');
 if(Math.abs(lastSceneCamera.vectors.z[1])>.08){const depths=sceneFocus&&body?[0,P.bounds(body)[2],P.bounds(body)[3]]:[0,z/2,z],rx=24,depthX=body?(P.bounds(body)[0]+P.bounds(body)[1])/2:a,depthY=body?body.y:d,r0=project([depthX,depthY,0]),r1=project([depthX,depthY,z]);arrow2([rx,r0[1]],[rx,r1[1]],'#7acac4','z↓');for(const depth of depths){const q=project([depthX,depthY,depth]);c.strokeStyle='#7acac4';c.beginPath();c.moveTo(rx-3,q[1]);c.lineTo(rx+3,q[1]);c.stroke();c.fillStyle='#b9dedc';c.font='10px Consolas';c.textAlign='right';c.fillText(format(depth),rx-5,q[1]+4);c.textAlign='left';}
 }
 for(const x of [b])label([x,d,0],String(format(x-origin.x)),'#efa5a5',6,16);label([a,e,0],String(format(e-origin.y)),'#acd0f2',-27,15);label([b,e,0],'地表 z = 0 m','#a9c8d0',-65,-10);
 if(origin.x>=a&&origin.x<=b&&origin.y>=d&&origin.y<=e){const o=project([origin.x,origin.y,0]);c.beginPath();c.arc(o[0],o[1],3,0,7);c.fillStyle='#d1e4ea';c.fill();c.fillText('O',o[0]+5,o[1]-4);}}
 // The compass uses the same camera basis, so it remains correct after every rotation.
 const hud=[w-74,h-75],vs=lastSceneCamera.vectors;for(const [key,color,name]of [['x','#ed7f83','东 x'],['y','#80b9ec','北 y'],['z','#7acac4','深 z']]){const v=vs[key];if(Math.hypot(...v)<.05){c.fillStyle=color;c.font='10px Microsoft YaHei';c.fillText(name+' ⊗',hud[0]+4,hud[1]+12);}else arrow2(hud,[hud[0]+v[0]*27,hud[1]+v[1]*27],color,name);}
 c.fillStyle='#88a5b7';c.font='10px Microsoft YaHei';c.fillText('方位随视角同步',w-123,h-117);c.font='10px Consolas,Microsoft YaHei';c.fillText(origin.x||origin.y?`局部原点 O = (${origin.x}, ${origin.y}) m`:'坐标单位 m · z 为地表下埋深',15,h-15);
 const active=state.bodies[selected];if(active){const pts=modelMeshes[selected].flat(),xs=pts.map(v=>v[0]-origin.x),ys=pts.map(v=>v[1]-origin.y),q=P.bounds(active);$('fwSpatialReadout').textContent=`${active.name}：x ${format(Math.min(...xs))}～${format(Math.max(...xs))} m；y ${format(Math.min(...ys))}～${format(Math.max(...ys))} m；顶面 ${format(q[2])} m，底面 ${format(q[3])} m。`;}else $('fwSpatialReadout').textContent='添加异常体后可查看位置和埋深。';
}
function densityAt(x,y,z){let rho=state.background;for(const b of state.bodies){if(!b.enabled)continue;const q=P.bounds(b),cx=(q[0]+q[1])/2,r=b.yaw*Math.PI/180,dx=x-cx,dy=y-b.y,lx=cx+Math.cos(r)*dx+Math.sin(r)*dy,ly=b.y-Math.sin(r)*dx+Math.cos(r)*dy;let hit=false;if(b.kind==='polygon')hit=Math.abs(ly-b.y)<=b.sy/2&&P.inside(b.points,lx,z);else {const a=(lx-b.x)/(b.sx/2),v=(ly-b.y)/(b.sy/2),w=(z-b.z)/(b.sz/2);hit=b.kind==='box'?Math.abs(a)<=1&&Math.abs(v)<=1&&Math.abs(w)<=1:b.kind==='cylinder'?a*a+v*v<=1&&Math.abs(w)<=1:a*a+v*v+w*w<=1;}if(hit)rho+=b.rho-state.background;}return rho;}
function drawSlice(){if(state.dimension!==3)return;const plane=$('fwSlicePlane').value,isXY=plane==='xy',isYZ=plane==='yz',position=+$('fwSliceY').value,width=isYZ?state.domain.north:state.domain.width,height=isXY?state.domain.north:state.domain.depth,a=axes($('fwSlice'),{x0:0,x1:width,y0:0,y1:height},!isXY),{c,X,Y}=a;const axis=isXY?'z':isYZ?'x':'y';$('fwSliceAxis').textContent=axis+' = ';$('fwSliceYOut').textContent=position+' m';for(let j=0;j<64;j++)for(let i=0;i<120;i++){const u=i*width/120,v=j*height/64,uc=u+width/240,vc=v+height/128,rho=isXY?densityAt(uc,vc,position):isYZ?densityAt(position,uc,vc):densityAt(uc,position,vc);c.fillStyle=densityColor(rho);c.fillRect(X(u),isXY?Y(v+height/64):Y(v),a.pw/120+.5,a.ph/64+.5);}labels(a,isYZ?'北坐标 y / m':'东坐标 x / m',isXY?'北坐标 y / m':'深度 z / m','实际空间切片 · '+axis+' = '+position+' m');}
let mapField='g';
section.querySelectorAll('[data-fw-field]').forEach(button=>button.onclick=()=>{
  mapField=button.dataset.fwField;
  section.querySelectorAll('[data-fw-field]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  $('fwMapReadout').textContent='悬停查看同一网格点的重磁读数。';
  drawMap();
});
function mapValue(p){return p[mapField];}
function mapLabel(){return mapField==='rtp'?'化极磁异常 RTP / nT':mapField==='dt'?'总场磁异常 ΔT / nT':'垂向重力异常 g_z / mGal';}
function resultRange(){return Math.max(.00001,...result.map.map(p=>Math.abs(mapValue(p))));}
function drawMap(){if(state.dimension!==3||!result||result.settings.dimension!==3||!result.map.length)return;const settings=result.settings,W=settings.domain.width,N=settings.domain.north,o=settings.observation||{xMin:0,xMax:W,yMin:0,yMax:N},range=mapView||{x0:o.xMin,x1:o.xMax,y0:o.yMin,y1:o.yMax},a=axes($('fwMap'),range),{c,X,Y}=a,limit=resultRange(),nx=settings.nx,ny=settings.ny,dx=(o.xMax-o.xMin)/(nx-1),dy=(o.yMax-o.yMin)/(ny-1),style=$('fwMapStyle').value;mapPlot=a;
if(style==='surface'){drawSurface(a,limit);return;}c.save();c.beginPath();c.rect(a.left,a.top,a.pw,a.ph);c.clip();if(style==='heat')for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const p=result.map[j*nx+i];c.fillStyle=fieldColor(mapValue(p),limit);c.fillRect(X(p.x-dx/2),Y(p.y+dy/2),a.pw*dx/(range.x1-range.x0)+1,a.ph*dy/(range.y1-range.y0)+1);}
const lerp=(p,q,v)=>{const t=(v-mapValue(p))/(mapValue(q)-mapValue(p));return [p.x+t*(q.x-p.x),p.y+t*(q.y-p.y)];};c.font='10px Consolas';for(let k=-4;k<=4;k++){const level=k*limit/5;c.beginPath();let label=null;for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const p=result.map[j*nx+i],q=result.map[j*nx+i+1],r=result.map[(j+1)*nx+i+1],s=result.map[(j+1)*nx+i];for(const tri of [[p,q,r],[p,r,s]]){const pts=[];for(let t=0;t<3;t++){const v=tri[t],u=tri[(t+1)%3];if((mapValue(v)<level)!==(mapValue(u)<level))pts.push(lerp(v,u,level));}if(pts.length===2){c.moveTo(X(pts[0][0]),Y(pts[0][1]));c.lineTo(X(pts[1][0]),Y(pts[1][1]));if(!label&&i>nx/4&&j>ny/4)label=pts[0];}}}c.strokeStyle=k===0?'#566875aa':'#172f4655';c.lineWidth=k===0?1.2:.7;c.stroke();if(label&&style==='contour'){c.fillStyle='#32485a';c.fillText(format(level),X(label[0]),Y(label[1]));}}
if($('fwStations').checked){c.fillStyle='#293c5277';for(const p of result.map){c.beginPath();c.arc(X(p.x),Y(p.y),1,0,7);c.fill();}}const p=mapLine||state.profile;c.beginPath();c.moveTo(X(p.x1),Y(p.y1));c.lineTo(X(p.x2),Y(p.y2));c.strokeStyle='#d72833';c.lineWidth=2;c.setLineDash([6,4]);c.stroke();c.setLineDash([]);
for(const end of [1,2])sectionPoint(a,p['x'+end],p['y'+end],5.3,'#fff','#d72833');
const mark=result.profile[cursorIndex];if(mark)sectionPoint(a,mark.x,mark.y,4.2,'#b7313e','#fff');
c.restore();labels(a,'东坐标 x / m','北坐标 y / m',mapLabel());colorLegend(a,limit);if(hover?.kind==='map'){c.strokeStyle='#1b3446';c.beginPath();c.arc(X(hover.x),Y(hover.y),5,0,7);c.stroke();}}
function colorLegend(a,limit){const {c,w}=a;for(let i=0;i<120;i++){c.fillStyle=fieldColor((i/119*2-1)*limit,limit);c.fillRect(w-162+i,7,1,8);}c.font='9px Consolas';c.fillStyle='#32485a';c.textAlign='right';c.fillText(format(-limit),w-166,15);c.fillText(format(limit),w-5,15);c.textAlign='left';}
function drawSurface(a,limit){const {c,w,h}=a,settings=result.settings,nx=settings.nx,ny=settings.ny,scale=Math.min(w,h)*.82*surfaceView.zoom,co=Math.cos(surfaceView.yaw),si=Math.sin(surfaceView.yaw),cp=Math.cos(surfaceView.pitch),sp=Math.sin(surfaceView.pitch),project=p=>{const obs=settings.observation||{xMin:0,xMax:settings.domain.width,yMin:0,yMax:settings.domain.north},x=(p.x-obs.xMin)/(obs.xMax-obs.xMin)-.5,y=(p.y-obs.yMin)/(obs.yMax-obs.yMin)-.5,z=mapValue(p)/limit*.38,u=x*co-y*si,v=x*si+y*co;return [w/2+u*scale,h*.56+(v*sp-z*cp)*scale,v*cp+z*sp];};c.fillStyle='#fff';c.fillRect(0,0,w,h);surfacePoints=result.map.map(project);const polys=[];for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const ix=[j*nx+i,j*nx+i+1,(j+1)*nx+i+1,(j+1)*nx+i],p=ix.map(k=>surfacePoints[k]);polys.push({p,z:p.reduce((s,v)=>s+v[2],0)/4,g:ix.reduce((s,k)=>s+mapValue(result.map[k]),0)/4});}polys.sort((a,b)=>b.z-a.z);c.save();c.beginPath();c.rect(a.left,a.top,a.pw,a.ph);c.clip();for(const face of polys){path(c,face.p,v=>v,v=>v);c.fillStyle=fieldColor(face.g,limit);c.fill();c.strokeStyle='#17344924';c.lineWidth=.5;c.stroke();}const line=(pts,text)=>{c.beginPath();pts.forEach((p,i)=>{const q=project(p);i?c.lineTo(q[0],q[1]):c.moveTo(q[0],q[1]);});c.strokeStyle='#4b6479';c.lineWidth=1;c.stroke();const end=project(pts.at(-1));c.fillStyle='#3d4a59';c.fillText(text,end[0]+4,end[1]);};line([{x:0,y:0,[mapField]:0},{x:settings.domain.width,y:0,[mapField]:0}],'x / m');line([{x:0,y:0,[mapField]:0},{x:0,y:settings.domain.north,[mapField]:0}],'y / m');line([{x:0,y:0,[mapField]:0},{x:0,y:0,[mapField]:limit}],mapField==='rtp'?'RTP':mapField==='dt'?'ΔT':'g_z');c.restore();c.fillStyle='#3d4a59';c.font='11px Microsoft YaHei';c.fillText(mapLabel(),16,20);colorLegend(a,limit);}
function westward(s){
  return s.dimension===2 && $('fwCurveAxis').value==='west';
}

// Map the physical section into the same horizontal coordinates as the profiles.
// A folded-back survey has no unique distance at a given x. Keep its model in x.
function propertyAxis(s,pts){
  const axis=$('fwCurveAxis').value,normal={project:x=>x,label:'水平坐标 x / m'};
  if(axis==='x'||axis==='west')return normal;
  const direction=Math.sign(pts.at(-1).x-pts[0].x);
  if(!direction||pts.some((p,i)=>i&&(p.x-pts[i-1].x)*direction<=0)){
    const r=P.sectionRange(s);
    return {...normal,range:[r.x0,r.x1]};
  }
  if(axis==='d')return {project:x=>(x-pts[0].x)*direction,label:'累计水平距离 / m'};
  const index=pts.map((p,i)=>[p.x,i+1]);
  if(direction<0)index.reverse();
  return {project:x=>x<index[0][0]?index[0][1]-direction:
    x>index.at(-1)[0]?index.at(-1)[1]+direction:P.groundAt(index,x),label:'站号'};
}
function propertyText(value,magnetic){
  const abs=Math.abs(value);
  return (value>0?'+':value<0?'−':'')+(abs&&abs<.001?abs.toExponential(1):magnetic&&Math.abs(abs-Number(abs.toFixed(2)))<1e-12?abs.toFixed(2):String(+abs.toPrecision(5)));
}
// Center the continuous scale on zero. Position is linear in physical units.
// Each model and its legend share the same color interpolation.
function materialScale(values,magnetic){
  const limit=Math.max(0,...values.map(Math.abs));
  const stops=[
    [-1,[22,75,139]],[-.5,[51,123,180]],[-.25,[99,169,216]],
    [-.1,[152,197,225]],[0,[241,239,231]],[.1,[245,184,148]],
    [.25,[246,149,102]],[.5,[224,87,64]],[1,[172,24,49]]
  ];
  const rgb=channels=>'rgb('+channels.join(',')+')';
  function color(value){
    const t=limit?Math.max(-1,Math.min(1,value/limit)):0;
    const i=stops.findIndex(([pos])=>pos>=t);
    if(i===0)return rgb(stops[0][1]);
    const [lo,a]=stops[i-1],[hi,b]=stops[i];
    return rgb(a.map((v,k)=>Math.round(v+(b[k]-v)*(t-lo)/(hi-lo))));
  }
  function legend({c,left,pw,h,w}){
    const y=h+4;
    c.save();
    c.font='11px Consolas,Microsoft YaHei';
    const gradient=c.createLinearGradient(left,0,left+pw,0);
    for(const [t,channels] of stops)gradient.addColorStop((1+t)/2,rgb(channels));
    c.fillStyle=limit?gradient:color(0);
    c.fillRect(left,y,pw,11);
    const label=v=>v===0?'0':propertyText(v,magnetic);
    let divisions=0;
    if(limit){
      for(const count of [8,4,2]){
        const widest=Math.max(...Array.from({length:count+1},(_,i)=>
          c.measureText(label(limit*(2*i/count-1))).width));
        if(pw/count>=widest+10||count===2){divisions=count;break;}
      }
    }
    c.textAlign='center';
    for(let i=0;i<=divisions;i++){
      const t=divisions?i/divisions:.5,x=left+t*pw;
      const text=label(limit*(2*t-1)),half=c.measureText(text).width/2;
      c.fillStyle='#516373';c.fillRect(x-.5,y+11,1,4);
      c.fillStyle='#243b50';
      c.fillText(text,Math.max(half+3,Math.min(x,w-half-3)),y+28);
    }
    c.restore();
  }
  return {color,legend};
}
function drawPropertyPair(){
  const s=result.settings,pts=result.profile,axis=propertyAxis(s,pts);
  const domain=P.sectionRange(s),ground=s.terrain?.points||[[domain.x0,0],[domain.x1,0]];
  const geometry=P.resolvedOutlines(s,true);
  const [x0,x1]=axis.range||[curvePlot.range.x0,curvePlot.range.x1];
  const z0=Math.min(domain.y0,...pts.map(p=>p.z)),z1=Math.max(domain.y1,...pts.map(p=>p.z));
  const pad=(z1-z0)*.055;
  const range={x0,x1,y0:z0-pad,y1:z1};
  const surface=[[domain.x0,ground[0][1]],...ground,[domain.x1,ground.at(-1)[1]]];
  for(const magnetic of [false,true]){
    const canvas=$(magnetic?'fwChiModel':'fwDensityModel');
    const a=axes(canvas,range,true,westward(s),true),{c,Y,left,top,pw,ph}=a;
    const X=x=>a.X(axis.project(x));
    const values=s.bodies.map(b=>magnetic?P.susceptibility(b):b.rho-s.background);
    const scale=materialScale(values.filter((v,i)=>geometry[i].length),magnetic);
    scale.legend(a);
    const title=magnetic?'磁化率差 Δχ / SI':'密度差 Δρ / (g/cm³)';
    labels(a,axis.label,'z / m（向下为正）',title);
    c.save();
    c.beginPath();c.rect(left,top,pw,ph);c.clip();
    path(c,[...surface,[domain.x1,domain.y1],[domain.x0,domain.y1]],X,Y);
    c.fillStyle=scale.color(0);c.fill();
    c.strokeStyle='#c9c4b8';c.lineWidth=.8;c.stroke();
    if(z0<0&&z1>0)sectionLine({...a,X},[[domain.x0,0],[domain.x1,0]],'#9e9686',1,[4,4]);
    sectionLine({...a,X},surface,'#416c57',1.45);
    const frame={...a,X};
    for(const p of pts)sectionPoint(frame,p.x,p.z,pts.length>200?1:1.75,'#263f47');
    geometry.forEach((parts,i)=>{
      if(!parts.length)return;
      const v=values[i];
      c.fillStyle=scale.color(v);
      c.strokeStyle=v<0?'#225882':v>0?'#a44032':'#aba797';
      c.lineWidth=.85;
      bodyPath(c,parts,X,Y);
      c.fill();
      if(parts.length>1)bodyPath(c,window.ForwardGeology.contours(parts),X,Y);
      c.stroke();
    });
    const p=pts[cursorIndex];
    if(p){
      const x=X(p.x);
      c.strokeStyle='#192e5366';c.beginPath();c.moveTo(x,top);c.lineTo(x,top+ph);c.stroke();
      sectionPoint(frame,p.x,p.z,4,'#ffecab','#3d5367');
    }
    c.restore();
  }
  $('fwPairInfo').textContent=(s.linear?linearText(s)+' · ':'')+(s.terrain?s.terrain.name+' · ':'')+pts.length+' 站 · '+
    (westward(s)?'从大 x 向小 x 读图 · ':'')+'蓝色为负差，红色为正差 · 背景密度 '+s.background+
    ' g/cm³ · '+fieldText(s)+(axis.range?' · 测线有折返或重复 x，模型单独按原始 x 显示。':'');
}
function curveCoordinate(p,i,s){
  const axis=s.dimension===2?$('fwCurveAxis').value:'d';
  return axis==='i'?i+1:axis==='west'?p.x:p[axis];
}
function drawCurve(){
  if(!result)return;
  poleNote();
  const gravity=drawChannel(false);
  drawChannel(true,gravity);
  if(result.settings.dimension===2)drawPropertyPair();
}
function drawChannel(magnetic,gravity){
  const pole=magnetic&&magMode==='rtp',compare=magnetic&&magMode==='compare';
  const pts=result.profile,key=pole?'rtp':magnetic?'dt':'g',parts=pole?'rtpBy':magnetic?'magBy':'by',
  color=pole?poleColor:magnetic?'#007c83':'#d92d3b',contributions=$('fwContributions').checked,relief=!magnetic&&result.settings.reliefDatum!==undefined,
  extra=relief?[{name:'地形引力',color:'#b46509',key:'terrainGz'},
    {name:'地下合计',color:'#00766e',key:'geology'}]:compare?[{name:'化极 RTP',color:poleColor,key:'rtp'}]:[],
  all=pts.flatMap(p=>[p[key],...extra.map(b=>p[b.key]),...(contributions?p[parts]:[])]),lo=all.reduce((a,b)=>Math.min(a,b),0),hi=all.reduce((a,b)=>Math.max(a,b),0),pad=Math.max((hi-lo)*.12,.0001),xr=pts.map((p,i)=>curveCoordinate(p,i,result.settings)),x0=Math.min(...xr),x1=Math.max(...xr),
  initial={x0:x0===x1?x0-.5:x0,x1:x0===x1?x1+.5:x1,y0:lo-pad,y1:hi+pad};
  let range=curveView||initial;
  if(magnetic&&curveView){
    // Share normalized zoom and pan while retaining independent vertical units.
    const scale=y=>initial.y0+(y-gravity.y0)*(initial.y1-initial.y0)/(gravity.y1-gravity.y0);
    range={...curveView,y0:scale(curveView.y0),y1:scale(curveView.y1)};
  }
  const a=axes($(magnetic?'fwMagCurve':'fwCurve'),range,false,westward(result.settings)),{c,X,Y}=a;
  if(!magnetic){
    curvePlot=a;
    const summary=$('fwReliefSummary');
    summary.hidden=!relief;
    if(relief){
      const values=pts.map(p=>p.terrainGz);
      summary.textContent='地形引力 '+Math.min(...values).toFixed(4)+' 至 '+Math.max(...values).toFixed(4)+' mGal · 基准 z = '+result.settings.reliefDatum+' m（橙色虚线） · 合成 = 地下 + 地形，再加噪声。送入反演时扣除地形引力。';
    }
    const entries=[{name:'重力 g_z / mGal',color:'#d92d3b'}];
    if(magMode!=='rtp')entries.push({name:'原始 ΔT / nT',color:'#007c83'});
    if(magMode!=='dt')entries.push({name:'化极 RTP / nT',color:poleColor});
    entries.push(...extra);
    if(contributions)result.settings.bodies.forEach((b,i)=>{
      if(b.enabled)entries.push({name:b.name,color:colors[i%colors.length]});
    });
    $('fwCurveLegend').replaceChildren(...entries.map(b=>{
      const span=document.createElement('span'),line=document.createElement('i');
      line.style.background=b.color;
      span.append(line,document.createTextNode(b.name));return span;
    }));
  }
  const xlabel=result.settings.dimension===3?'沿测线距离 / m':({x:'水平坐标 x / m',west:'水平坐标 x / m',d:'累计水平距离 / m',i:'站号'})[$('fwCurveAxis').value];
  const title=pole?'化极 RTP · nT':magnetic?'原始 ΔT · nT':'重力 g_z · mGal';
  labels(a,xlabel,pole?'化极 RTP / nT':magnetic?'磁异常 ΔT / nT':'重力异常 g_z / mGal',
    compare?'':title+(contributions?'   虚线为各体贡献':''));
  if(compare){
    c.save();c.font='11px Microsoft YaHei';
    for(const [x,col,name] of [[a.left,color,'原始 ΔT'],[a.left+83,poleColor,'化极 RTP']]){
      c.fillStyle=col;c.fillRect(x,12,16,2.5);c.fillText(name,x+21,17);
    }
    if(contributions&&a.pw>265){c.fillStyle='#455a71';c.fillText('虚线为原场分体贡献',a.left+162,17);}
    c.restore();
  }
  c.save();c.beginPath();c.rect(a.left,a.top,a.pw,a.ph);c.clip();
  const plot=(values,col,dash=[])=>{
    c.beginPath();
    values.forEach((value,i)=>i?c.lineTo(X(xr[i]),Y(value)):c.moveTo(X(xr[i]),Y(value)));
    c.strokeStyle=col;c.lineWidth=dash.length?1.3:2.2;c.setLineDash(dash);c.stroke();c.setLineDash([]);
  };
  c.beginPath();c.moveTo(a.left,Y(0));c.lineTo(a.left+a.pw,Y(0));c.strokeStyle='#8a929a';c.setLineDash([2,3]);c.stroke();c.setLineDash([]);
  if(contributions)result.settings.bodies.forEach((b,i)=>{
    if(b.enabled)plot(pts.map(p=>p[parts][i]),colors[i%colors.length],[5,4]);
  });
  for(const b of extra)if(b.key!=='rtp')plot(pts.map(p=>p[b.key]),b.color,[9,3]);
  const series=[{key,color}];
  if(compare)series.push(extra[0]);
  for(const line of series){
    plot(pts.map(p=>p[line.key]),line.color);
    if(result.settings.terrain||result.settings.stations){
      c.fillStyle=line.color;
      for(const [i,p] of pts.entries()){
        c.beginPath();c.arc(X(xr[i]),Y(p[line.key]),pts.length>250?1:2.15,0,Math.PI*2);c.fill();
      }
    }
  }
  if(pts[cursorIndex]){
    const p=pts[cursorIndex],x=X(xr[cursorIndex]);
    c.beginPath();c.moveTo(x,a.top);c.lineTo(x,a.top+a.ph);c.strokeStyle='#354b6b66';c.stroke();
    for(const line of series){
      c.beginPath();c.arc(x,Y(p[line.key]),4,0,7);c.fillStyle=line.color;c.fill();
    }
  }
  c.restore();
  return initial;
}
function render(){if(jointStudio?.render())return;if(document.body.dataset.atlas&&document.body.dataset.atlas!=='forward')return;drawEditor();drawScene();drawSlice();drawMap();drawCurve();syncTraditional();}
function screen(e,canvas){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
function editPoint(e,frame=editPlot){return frame.inv(...screen(e,$('fwEditor'))).map(v=>$('fwSnap').checked?Math.round(v/10)*10:v);}
function pointSegment(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);}
function sizeHandle(e,b){
  if(!b||b.kind==='polygon'||!b.enabled)return null;
  const [x0,x1,z0,z1]=P.bounds(b),frame=editPlot,[px,py]=screen(e,$('fwEditor'));
  const corners=[[x0,z0],[x1,z1]];
  const i=corners.findIndex(([x,z])=>Math.hypot(frame.X(x)-px,frame.Y(z)-py)<10);
  return i<0?null:{opposite:corners[1-i],sign:i?1:-1};
}
function vertexHit(e){const b=state.bodies[selected];if(!b||b.kind!=='polygon')return -1;const p=screen(e,$('fwEditor'));return b.points.findIndex(v=>Math.hypot(editPlot.X(v[0])-p[0],editPlot.Y(v[1])-p[1])<10);}
$('fwEditor').addEventListener('pointerdown',e=>{if(panSection(e,'down')||handleLayerPointer(e,'down')||sectionTools.down(e)||e.button!==0||!editPlot)return;const p=editPoint(e);if(drawing){draft.push(p);drawEditor();return;}const handle=sizeHandle(e,state.bodies[selected]),vertex=vertexHit(e);if(handle)drag={kind:'size',...handle,start:p,original:copy(state),moved:false};else if(vertex>=0)drag={kind:'vertex',vertex,start:p,original:copy(state),moved:false};else {let hit=-1;state.bodies.forEach((b,i)=>{if(b.enabled&&P.inside(P.outline(b),...p))hit=i;});if(hit>=0){selected=hit;sync();drag={kind:'body',start:p,original:copy(state),moved:false};}else return;}e.currentTarget.setPointerCapture(e.pointerId);drawEditor();});
$('fwEditor').addEventListener('pointermove',e=>{if(panSection(e,'move')||handleLayerPointer(e,'move')||sectionTools.move(e)||!drag||!['vertex','body','size'].includes(drag.kind))return;const p=editPoint(e),n=copy(drag.original),b=n.bodies[selected],dx=p[0]-drag.start[0],dz=p[1]-drag.start[1];if(drag.kind==='vertex')b.points[drag.vertex]=p;else if(drag.kind==='size'){
  const [a,c]=drag.opposite,k=drag.sign;
  let sx=Math.max(1,k*(p[0]-a)),sz=Math.max(1,k*(p[1]-c));
  if(b.kind==='sphere'){sx=sz=(sx+sz)/2;b.sy=sx;}
  Object.assign(b,{x:a+k*sx/2,z:c+k*sz/2,sx,sz});
}else {b.x+=dx;b.z+=dz;if(b.kind==='polygon')b.points=b.points.map(v=>[v[0]+dx,v[1]+dz]);}try{P.validate(n);state=n;drag.moved=true;drawEditor();drawScene();drawSlice();notify('松开鼠标后更新计算。');}catch(e){notify(e.message);}});
function finishDrag(){if(!drag)return;if(['vertex','body','size'].includes(drag.kind)&&drag.moved){history.push(drag.original);future=[];persist();sync();invalidate();notify('模型已修改。');}drag=null;}
$('fwEditor').addEventListener('pointerup',()=>{if(!panSection(null,'up')&&!handleLayerPointer(null,'up')&&!sectionTools.up())finishDrag();});$('fwEditor').addEventListener('pointercancel',()=>{if(!panSection(null,'cancel')&&!handleLayerPointer(null,'cancel')&&!sectionTools.up(true))finishDrag();});
$('fwEditor').addEventListener('dblclick',e=>{if(handleLayerPointer(e,'insert'))return;if(sectionTools.mode()==='events'){sectionTools.insertEventPoint(e);return;}if(sectionTools.mode()!=='body'||drawing)return;const b=state.bodies[selected];if(!b||b.kind!=='polygon')return;const p=screen(e,$('fwEditor')),points=b.points;let edge=-1,dist=12;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],v=pointSegment(p,[editPlot.X(a[0]),editPlot.Y(a[1])],[editPlot.X(b[0]),editPlot.Y(b[1])]);if(v<dist){edge=i;dist=v;}}if(edge>=0){const n=copy(state);n.bodies[selected].points.splice(edge+1,0,editPoint(e));commit(n,'已插入顶点。');}});
$('fwEditor').addEventListener('contextmenu',e=>{e.preventDefault();if(handleLayerPointer(e,'remove')||sectionTools.remove(e))return;if(drawing){draft.pop();drawEditor();return;}const v=vertexHit(e);if(v>=0){const n=copy(state);n.bodies[selected].points.splice(v,1);commit(n,'已删除顶点。');}});
function toggleDraw(on) {
  drawing=on;
  draft=[];
  $('fwFinish').hidden=$('fwCancelDraw').hidden=!on;
  $('fwDraw').textContent=on?'绘制中…':'✎ 画多边形';
  if(on)$('fwDeltaRhoEditor').value=+(3.1-state.background).toPrecision(14);
  syncEditorDensity();
  contrastSlider.sync();
  $('fwEditor').focus();
  notify(on?'单击添加顶点，按 Enter 或“完成”闭合，Escape 取消。':'已结束绘制。');
  drawEditor();
}

function finishDraw() {
  if(!drawing)return;
  let rho;
  try {rho=readEditorDensity();}
  catch(e) {
    $('fwEditorDensityHelp').textContent=e.message;
    $('fwDeltaRhoEditor').focus();
    return;
  }
  try {
    P.validatePolygon(draft);
    if(addBody('polygon',copy(draft),rho))toggleDraw(false);
  }catch(e){notify(e.message);}
}
$('fwApplyDeltaRho').onclick=applyEditorDensity;
$('fwDeltaRhoEditor').onkeydown=e=>{
  if(e.key==='Enter'&&!drawing){e.preventDefault();applyEditorDensity();}
};
$('fwDraw').onclick=()=>toggleDraw(!drawing);$('fwFinish').onclick=finishDraw;$('fwCancelDraw').onclick=()=>toggleDraw(false);
$('fwScene').oncontextmenu=e=>e.preventDefault();$('fwScene').addEventListener('pointerdown',e=>{const p=screen(e,e.currentTarget);drag={kind:e.shiftKey||e.button===2?'pan':'orbit',start:p,last:p,moved:false};e.currentTarget.setPointerCapture(e.pointerId);});
$('fwScene').addEventListener('pointermove',e=>{if(!drag||!['orbit','pan'].includes(drag.kind))return;const p=screen(e,e.currentTarget),dx=p[0]-drag.last[0],dy=p[1]-drag.last[1];if(Math.hypot(p[0]-drag.start[0],p[1]-drag.start[1])>3)drag.moved=true;if(drag.kind==='pan'){view.panX+=dx;view.panY+=dy;}else {view.yaw+=dx*.008;view.pitch=Math.max(-1.5,Math.min(1.5,view.pitch+dy*.008));}drag.last=p;drawScene();});
$('fwScene').addEventListener('pointerup',e=>{if(drag&&!drag.moved){const p=screen(e,e.currentTarget);for(let i=faces.length-1;i>=0;i--)if(P.inside(faces[i].p.map(p=>p.slice(0,2)),...p)){selected=faces[i].index;sync();render();break;}}drag=null;});$('fwScene').addEventListener('pointercancel',()=>drag=null);
$('fwScene').addEventListener('wheel',e=>{e.preventDefault();view.zoom=Math.max(.25,Math.min(5,view.zoom*Math.exp(-e.deltaY*.001)));drawScene();},{passive:false});
$('fwScene').addEventListener('keydown',e=>{const k=e.key;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(k))return;e.preventDefault();if(k==='ArrowLeft')view.yaw-=.1;if(k==='ArrowRight')view.yaw+=.1;if(k==='ArrowUp')view.pitch-=.1;if(k==='ArrowDown')view.pitch+=.1;if(k==='+'||k==='=')view.zoom=Math.min(5,view.zoom*1.1);if(k==='-')view.zoom=Math.max(.25,view.zoom/1.1);drawScene();});
function zoomPlot(e,kind){const a=kind==='map'?mapPlot:curvePlot;if(!a)return;e.preventDefault();plotZoom(kind,Math.exp(Math.max(-1,Math.min(1,e.deltaY*.001))),a.inv(...screen(e,e.currentTarget)));}
for(const [id,kind]of [['fwMap','map'],['fwCurve','curve'],['fwMagCurve','curve']]){const canvas=$(id);canvas.addEventListener('wheel',e=>zoomPlot(e,kind),{passive:false});canvas.addEventListener('pointerdown',e=>{if(kind==='map'&&$('fwMapStyle').value==='surface'){drag={kind:'surface',last:screen(e,canvas)};canvas.setPointerCapture(e.pointerId);return;}if(kind==='map'&&!e.shiftKey){
  if(!mapPlot)return;
  const [x,y]=screen(e,canvas),p=state.profile;
  const end=[1,2].find(i=>Math.hypot(mapPlot.X(p['x'+i])-x,mapPlot.Y(p['y'+i])-y)<13);
  if(end){drag={kind:'map-line',end,moved:false};mapLine={...p};canvas.setPointerCapture(e.pointerId);}
  return;
}const a=kind==='map'?mapPlot:curvePlot;if(!a)return;drag={kind:'plot-'+kind,start:screen(e,canvas),range:{...a.range}};canvas.setPointerCapture(e.pointerId);});canvas.addEventListener('pointermove',e=>{const a=kind==='map'?mapPlot:curvePlot;if(!a||!result)return;const p=screen(e,canvas);if(drag?.kind==='map-line'){
  const [x,y]=a.inv(...p),end=drag.end;
  mapLine['x'+end]=+Math.max(0,Math.min(state.domain.width,x)).toFixed(3);
  mapLine['y'+end]=+Math.max(0,Math.min(state.domain.north,y)).toFixed(3);
  drag.moved=true;drawMap();return;
}if(drag?.kind==='surface'){surfaceView.yaw+=(p[0]-drag.last[0])*.009;surfaceView.pitch=Math.max(-1.4,Math.min(1.4,surfaceView.pitch+(p[1]-drag.last[1])*.009));drag.last=p;drawMap();return;}if(drag?.kind==='plot-'+kind){const dx=(a.reverse?-1:1)*(p[0]-drag.start[0])/a.pw*(drag.range.x1-drag.range.x0),dy=(p[1]-drag.start[1])/a.ph*(drag.range.y1-drag.range.y0),r=drag.range,n={x0:r.x0-dx,x1:r.x1-dx,y0:r.y0+dy,y1:r.y1+dy};if(kind==='map'){mapView=n;drawMap();}else {curveView=n;drawCurve();}return;}if(kind==='map'){if($('fwMapStyle').value==='surface'){let index=0,dist=Infinity;surfacePoints.forEach((v,i)=>{const d=Math.hypot(p[0]-v[0],p[1]-v[1]);if(d<dist){dist=d;index=i;}});const v=result.map[index];if(v)$('fwMapReadout').textContent=`曲面网格 x=${format(v.x)} m · y=${format(v.y)} m · g_z=${v.g.toFixed(6)} mGal · ΔT=${v.dt.toFixed(3)} nT · RTP=${v.rtp.toFixed(3)} nT · 拖动旋转 / 滚轮缩放`;return;}if(!result.map.length)return;const [x,y]=a.inv(...p),s=result.settings,i=Math.max(0,Math.min(s.nx-1,Math.round((x-(s.observation?.xMin||0))/((s.observation?.xMax??s.domain.width)-(s.observation?.xMin||0))*(s.nx-1)))),j=Math.max(0,Math.min(s.ny-1,Math.round((y-(s.observation?.yMin||0))/((s.observation?.yMax??s.domain.north)-(s.observation?.yMin||0))*(s.ny-1)))),v=result.map[j*s.nx+i];hover={kind,x:v.x,y:v.y};$('fwMapReadout').textContent=`最近网格点 x=${format(v.x)} m，y=${format(v.y)} m，g_z=${v.g.toFixed(6)} mGal · ΔT=${v.dt.toFixed(3)} nT · RTP=${v.rtp.toFixed(3)} nT`;drawMap();}else {const [x]=a.inv(...p),s=result.settings,pts=result.profile;let index=0,best=Infinity;pts.forEach((p,i)=>{const d=Math.abs(curveCoordinate(p,i,s)-x);if(d<best){best=d;index=i;}});markCurveStation(index);}});canvas.addEventListener('pointerup',()=>{
  if(drag?.kind==='map-line'){
    const next=mapLine,moved=drag.moved;mapLine=null;
    if(moved){const n=copy(state);n.profile=next;ignoreMapClick=true;commit(n,'已移动地图测线端点。');setTimeout(()=>ignoreMapClick=false,0);}
    drawMap();
  }
  drag=null;
});canvas.addEventListener('pointercancel',()=>{drag=null;if(mapLine){mapLine=null;drawMap();}});canvas.addEventListener('pointerleave',()=>{hover=null;kind==='map'?drawMap():drawCurve();});}
$('fwMap').addEventListener('click',e=>{if(ignoreMapClick||e.shiftKey||!mapPlot||!result||$('fwMapStyle').value==='surface')return;const [x,y]=mapPlot.inv(...screen(e,$('fwMap')));if(x<0||x>state.domain.width||y<0||y>state.domain.north)return;const n=copy(state);n.profile={...n.profile,x1:0,x2:n.domain.width,y1:Math.round(y),y2:Math.round(y)};commit(n,'已将剖面移到 y='+Math.round(y)+' m。');});
$('fwApply').onclick=applyBody;$('fwBackground').onchange=()=>{try{const n=copy(state);n.background=num('fwBackground');commit(n);}catch(e){notify(e.message);}};$('fwAdd').onclick=()=>addBody($('fwNewKind').value);
for(const [id,direction] of [['fwBodyUp',-1],['fwBodyDown',1]])$(id).onclick=()=>{
  const n=copy(state),target=selected+direction;
  if(target<0||target>=n.bodies.length)return;
  [n.bodies[selected],n.bodies[target]]=[n.bodies[target],n.bodies[selected]];
  if(commit(n,'地质体顺序已更新。')){selected=target;sync();render();}
};
$('fwMethod').onchange=()=>{$('fwOverlap').disabled=$('fwMethod').value==='legacy';};
$('fwDuplicate').onclick=()=>{if(state.bodies.length>=20)return notify('最多 20 个异常体。');const n=copy(state),b=copy(n.bodies[selected]);b.id='body-'+Date.now();b.name+=' 副本';n.bodies.push(b);if(commit(n,'已复制；重叠区按当前方法处理。')){selected=n.bodies.length-1;sync();render();}};
$('fwDelete').onclick=()=>{const n=copy(state);n.bodies.splice(selected,1);commit(n,'已删除，可撤销。');};$('fwApplyVertices').onclick=()=>{const n=copy(state);try{n.bodies[selected].points=$('fwVertices').value.trim().split(/\n/).map(line=>line.trim().split(/[,，\s]+/).map(Number));commit(n);}catch(e){notify(e.message);}};
$('fwApplySettings').onclick=applySettings;
function syncContactBeds(model) {
  function fromBodies(config,prefix,start){
    if(!config)return;
    config.beds=config.beds.map((bed,i)=>{
      const band=model.bodies.find(b=>b.surfaceContact===true&&b.id===prefix+(i+start));
      return band?{name:band.name,contrast:+(band.rho-model.background).toPrecision(12)}:bed;
    });
  }
  fromBodies(model.contactConfig,'topo-bed-',1);
  fromBodies(model.horizonConfig,'horizon-',0);
}
function syncContactForm(range) {
  const config=state.contactConfig;
  const key=JSON.stringify([range.x0,range.x1,range.y1,config]);
  if($('fwContacts').dataset.config===key)return;
  $('fwContacts').dataset.config=key;
  const width=range.x1-range.x0;
  const contacts=config?.contacts||[.25,.5,.75].map(t=>({
    topX:+(range.x0+width*t).toFixed(6),bottomX:+(range.x0+width*(t-.1)).toFixed(6),knots:[]
  }));
  const beds=config?.beds||Array.from({length:contacts.length+1},(_,i)=>({name:'第 '+(i+1)+' 带',contrast:i%2?.8:-.5}));
  $('fwContacts').value=contacts.map(c=>[[c.topX,c.bottomX],...c.knots].map(p=>p.join(', ')).join(' | ')).join('\n');
  $('fwContactBeds').value=beds.map(b=>b.name+', '+b.contrast).join('\n');
}

$('fwLayerLayout').onchange=()=>{
  const mode=$('fwLayerLayout').value;
  $('fwContactForm').hidden=mode!=='contacts';
  $('fwStackForm').hidden=mode!=='stack';
  $('fwHorizonForm').hidden=mode!=='horizon';
  syncBedSliders();
  drawEditor();
};
function layerRows(){
  const type=$('fwLayerLayout').value;
  const id={contacts:'fwContactBeds',horizon:'fwHorizonBeds',stack:'fwLayerBeds'}[type];
  const rows=$(id).value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(row=>row.split(/[,，]/).map(s=>s.trim()));
  return {type,id,rows};
}
function syncBedSliders(){
  const {type,rows}=layerRows(),select=$('fwLayerTuneSelect');
  const index=Math.max(0,Math.min(rows.length-1,Number(select.value)||0));
  const names=rows.map((row,i)=>row[0]||'岩性 '+(i+1));
  const key=JSON.stringify(names);
  if(select.dataset.items!==key){
    select.dataset.items=key;
    select.replaceChildren(...names.map((name,i)=>new Option(name,String(i))));
  }
  select.value=index;
  $('fwLayerTuneThicknessLabel').hidden=type!=='stack';
  const chosen=rows[index];
  $('fwLayerTuneDensity').value=chosen?.[type==='stack'?2:1]??'';
  $('fwLayerTuneThickness').value=chosen?.[1]??'';
  $('fwLayerTuneDensity').disabled=!chosen;
  $('fwLayerTuneThickness').disabled=!chosen||type!=='stack';
  bedRanges.forEach(control=>control.sync());
}
function adjustBed(which){
  const {type,id,rows}=layerRows(),i=Number($('fwLayerTuneSelect').value),line=rows[i];
  if(!line)return;
  const delta=which==='density',field=delta?'fwLayerTuneDensity':'fwLayerTuneThickness';
  if(!$(field).value.trim())return;
  line[delta&&type==='stack'?2:1]=$(field).value;
  $(id).value=rows.map(row=>row.join(', ')).join('\n');
  $('fwPreviewLayers').checked=true;
  drawEditor();
}

function readBandDensity(id){
  return $(id).value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map((line,i)=>{
    const [name,rho,...rest]=line.split(/[,，]/).map(s=>s.trim());
    if(!name||!rho||rest.length||!Number.isFinite(Number(rho)))throw Error('第 '+(i+1)+' 层需填写岩性名称和密度差。');
    return {name,contrast:Number(rho)};
  });
}
function layerModel(type){
  const n=copy(state);
  if(type==='contacts'){
    const pair=(value,where)=>{
      const fields=value.split(/[,，]/).map(s=>s.trim());
      if(fields.length!==2||fields.some(v=>!v||!Number.isFinite(Number(v))))throw Error(where+'应填写两个有效的坐标。');
      return fields.map(Number);
    };
    const contacts=$('fwContacts').value.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map((line,i)=>{
      const [ends,...middle]=line.split(/\s*[|｜]\s*/);
      const where='第 '+(i+1)+' 条界线';
      const [topX,bottomX]=pair(ends,where+'的两端');
      return {topX,bottomX,knots:middle.map(k=>pair(k,where+'的折点'))};
    });
    const beds=readBandDensity('fwContactBeds');
    const bands=T.makeContactLayers(n,contacts,beds);
    const previous=new Map(n.bodies.filter(b=>b.surfaceContact===true).map(b=>[b.id,b]));
    for(const band of bands)if(previous.has(band.id))Object.assign(band,{enabled:previous.get(band.id).enabled,chi:previous.get(band.id).chi});
    n.bodies=[...bands,...n.bodies.filter(b=>!(b.surfaceContact===true&&String(b.id).startsWith('topo-bed-')))];
    n.contactConfig={contacts,beds};
  }else if(type==='horizon'){
    const interfaces=$('fwHorizonText').value.trim().split(/\r?\n/).filter(l=>l.trim())
      .map(line=>T.parsePoints(line.replace(/[|｜]/g,'\n')));
    const beds=readBandDensity('fwHorizonBeds');
    const layers=T.horizonLayers(n,interfaces,beds),old=new Map(n.bodies.map(b=>[b.id,b]));
    for(const b of layers)if(old.has(b.id))Object.assign(b,{enabled:old.get(b.id).enabled,chi:old.get(b.id).chi});
    n.bodies=[...layers,...n.bodies.filter(b=>!String(b.id).startsWith('horizon-'))];
    n.horizonConfig={interfaces,beds};
  }else{
    const beds=$('fwLayerBeds').value.trim().split(/\r?\n/).filter(l=>l.trim()).map((line,i)=>{
      const [name,thickness,contrast,...rest]=line.trim().split(/[,，]/).map(s=>s.trim());
      if(!name||!thickness||!contrast||rest.length)throw Error('第 '+(i+1)+' 行请填写名称、垂厚和密度差。');
      return {name,thickness:Number(thickness),contrast:Number(contrast)};
    });
    n.bodies.push(...T.makeLayers(n,{x1:num('fwLayerX1'),x2:num('fwLayerX2'),dip:num('fwLayerDip'),
      burial:num('fwLayerBurial'),beds}));
  }
  return n;
}
function applyLayers(type){
  try{
    const model=layerModel(type);
    if(commit(model,'层界和岩性已应用。')){
      if(type==='stack')$('fwPreviewLayers').checked=false;
      selected=type==='stack'?state.bodies.length-1:0;sync();render();return true;
    }
  }catch(e){notify(e.message);$('fwLayerPreviewStatus').textContent=e.message;}
  return false;
}
for(const [id,type] of [['fwApplyContacts','contacts'],['fwApplyHorizons','horizon'],['fwAddLayers','stack']]){
  $(id).onclick=()=>applyLayers(type);
}
let layerGesture=null;
function previewLayers(){
  if(sectionTools.mode()!=='layers'||!$('fwPreviewLayers').checked)return null;
  try{
    const type=$('fwLayerLayout').value,n=layerModel(type),range=P.sectionRange(n);
    const data=type==='contacts'?n.contactConfig.contacts:type==='horizon'?n.horizonConfig.interfaces:[];
    const z=x=>n.terrain?P.groundAt(n.terrain.points,x):0;
    const guides=data.map(item=>type==='contacts'?[[item.topX,z(item.topX)],...item.knots,[item.bottomX,range.y1]]:item);
    const label=type==='stack'?'平行地层预览 · 用滑块调倾角、位置和埋深。':
      '层界预览 · 拖动蓝色节点，双击线段插点，右击删除内部节点。';
    $('fwLayerPreviewStatus').textContent=label;
    return {n,type,guides,data};
  }catch(e){$('fwLayerPreviewStatus').textContent=e.message;return null;}
}
function drawLayerGuides(a,preview){
  for(const [i,line] of preview.guides.entries()){
    sectionLine(a,line,'#276e91',1.65,[5,3]);
    for(const [j,[x,z]] of line.entries())sectionPoint(a,x,z,
      layerGesture?.i===i&&layerGesture?.j===j?6:4.7,'#fff','#276e91');
  }
}
function writeLayerGeometry(type,data){
  if(type==='contacts')$('fwContacts').value=data.map(c=>[[c.topX,c.bottomX],...c.knots].map(p=>p.join(', ')).join(' | ')).join('\n');
  else $('fwHorizonText').value=data.map(line=>line.map(p=>p.join(', ')).join(' | ')).join('\n');
  drawEditor();
}
function handleLayerPointer(e,action){
  if(sectionTools.mode()!=='layers')return false;
  const frame=layerGesture?.frame||editPlot;
  if(!frame)return true;
  const existing=type=>type==='contacts'?state.contactConfig:state.horizonConfig;
  if(action==='move'&&layerGesture){
    const g=layerGesture,[x,z]=editPoint(e,g.frame).map(v=>+v.toFixed(5)),n=copy(g.start);
    if(g.type==='contacts'){
      const c=n[g.i];
      if(g.j===0)c.topX=x;
      else if(g.j===g.guide.length-1)c.bottomX=x;
      else c.knots[g.j-1]=[x,z];
    }else{
      const line=n[g.i],prev=line[g.j-1]?.[0]??-20000,next=line[g.j+1]?.[0]??20000;
      line[g.j]=[Math.min(next-.001,Math.max(prev+.001,x)),z];
    }
    g.changed=true;
    writeLayerGeometry(g.type,n);
    return true;
  }
  if(action==='up'||action==='cancel'){
    const g=layerGesture;
    layerGesture=null;
    if(g?.changed){
      if(action==='cancel')writeLayerGeometry(g.type,g.start);
      else if(existing(g.type))applyLayers(g.type);
    }
    drawEditor();
    return true;
  }
  if(action==='move')return true;
  const preview=previewLayers();
  if(!preview||preview.type==='stack')return true;
  const pt=screen(e,$('fwEditor'));
  let hit=null,best=13;
  for(const [i,points] of preview.guides.entries())for(const [j,[x,z]] of points.entries()){
    const d=Math.hypot(pt[0]-frame.X(x),pt[1]-frame.Y(z));
    if(d<best){best=d;hit={i,j,guide:points};}
  }
  const {type,data}=preview;
  if(action==='down'&&e.button===0&&hit){
    layerGesture={...hit,type,start:copy(data),frame};
    $('fwEditor').setPointerCapture(e.pointerId);
  }
  if(action==='remove'&&hit&&hit.j>0&&hit.j<hit.guide.length-1){
    if(type==='contacts')data[hit.i].knots.splice(hit.j-1,1);
    else data[hit.i].splice(hit.j,1);
    writeLayerGeometry(type,data);
    if(existing(type))applyLayers(type);
  }
  if(action==='insert'){
    let edge=null,distance=14;
    for(const [i,line] of preview.guides.entries())for(let j=1;j<line.length;j++){
      const point=([x,z])=>[frame.X(x),frame.Y(z)];
      const d=pointSegment(pt,point(line[j-1]),point(line[j]));
      if(d<distance){distance=d;edge={i,j};}
    }
    if(edge){
      const xy=editPoint(e).map(x=>+x.toFixed(5));
      if(type==='contacts')data[edge.i].knots.splice(edge.j-1,0,xy);
      else data[edge.i].splice(edge.j,0,xy);
      writeLayerGeometry(type,data);
      if(existing(type))applyLayers(type);
    }
  }
  return true;
}

$('fwTopoImport').onclick=()=>$('fwTopoFile').click();
$('fwTopoFile').onchange=async()=>{
  const input=$('fwTopoFile'),file=input.files[0];
  if(!file)return;
  try {
    if(file.size>2e6)throw Error('测点文件不能超过 2 MB。');
    const points=T.parsePoints(await file.text(),false);
    const model=$('fwKeepBodies').checked?state:P.example(2);
    if(model!==state){
      model.bodies=[];
      const [x0,x1]=T.surveySpan(points);
      model.domain.xMin=x0;model.domain.width=Math.max(1,x1-x0);
    }
    groundEditor.open({points,fileName:file.name.slice(0,150),model});
  } catch(e) {notify('测线导入失败：'+e.message);}
  finally {input.value='';}
};
$('fwApplyProfile').onclick=applyProfile;
section.querySelectorAll('[data-fw-dimension]').forEach(button=>button.onclick=()=>{
  const dimension=+button.dataset.fwDimension;
  if(dimension===state.dimension)return;
  const previous=state;
  sectionView=null;cursorIndex=null;
  const specific=state.terrain||state.contactConfig||state.stations||state.events||state.clipGround||
    state.overlap!==undefined||state.domain.xMin!==undefined;
  const n=parked.has(dimension)?copy(parked.get(dimension)):specific&&dimension===3?P.example(3):copy(state);
  n.dimension=dimension;
  if(dimension===2){
    n.profile.y2=n.profile.y1;
    if(!n.stations&&!n.terrain&&Math.abs(n.profile.x2-n.profile.x1)<1){
      const range=P.sectionRange(n);
      n.profile.x1=range.x0;n.profile.x2=range.x1;
    }
  }
  if(commit(n,'已切换维度，另一维度的工作模型可切回。')){
    parked.set(previous.dimension,previous);
    persist();result=null;resultStale();render();
  }
});
$('fwPreset').onchange=()=>{const preset=$('fwPreset').value;if(!preset)return;sectionView=null;cursorIndex=null;if(preset.startsWith('topo-')){loadTopoCase(preset.slice(5));$('fwPreset').value='';return;}const n=P.example(state.dimension);if(preset==='reference'){if(n.dimension===2){n.method='legacy';n.profile.n=41;}}else if(preset==='blank')n.bodies=[];else n.bodies=[{...n.bodies[0],name:'高密度球体',kind:'sphere',rho:3.2,x:700,y:850,z:350,sx:240,sy:240,sz:240},{...n.bodies[1],name:'低密度空洞',kind:'ellipsoid',rho:1.8,x:1350,y:1200,z:600,sx:400,sy:500,sz:300}];if(commit(n,'示例已载入，可撤销。'))selected=0;$('fwPreset').value='';sync();};
function showResults(){
  $('fwCurveCard').scrollIntoView({block:'start'});
}
$('fwResultsJump').onclick=showResults;
$('fwBoard').onclick=()=>{loadTopoCase('board');if(!$('fwAuto').checked)calculate();showResults();};
function loadTopoCase(kind) {
  const linear=kind==='linear';
  if(linear)kind='board';
  cursorIndex=null;
  if(kind==='board'){
    $('fwCurveAxis').value='west';
    $('fwContributions').checked=false;
  }
  sectionView=null;
  const model=linear?linearBoard():T.example(kind);
  if(linear)$('fwLinear').open=true;
  if(commit(model,'已载入 topo.dat · '+(linear?'线性同源六体':kind==='layers'?'陡倾岩性带':kind==='board'?'87 站 · 白板六异常体':'正负异常体')+'。')){
    selected=0;curveView=null;
    $('fwSnap').checked=false;
    $('fwTerrainSettings').open=kind==='layers';
    if(kind==='layers'){$('fwLayerLayout').value='contacts';$('fwLayerLayout').onchange();}
    sync();render();
  }
}
$('fwUndo').onclick=()=>undo();$('fwRedo').onclick=()=>undo(true);$('fwCalculate').onclick=calculate;$('fwAuto').onchange=()=>{if($('fwAuto').checked)calculate();};
for(const id of ['fwWire','fwOpacity','fwExaggeration','fwSceneRefs'])$(id).oninput=drawScene;$('fwSliceY').oninput=drawSlice;$('fwSlicePlane').onchange=()=>{const plane=$('fwSlicePlane').value,max=plane==='xy'?state.domain.depth:plane==='yz'?state.domain.width:state.domain.north;$('fwSliceY').max=max;$('fwSliceY').value=max/2;drawSlice();};for(const id of ['fwContributions','fwMapStyle','fwStations'])$(id).onchange=render;
$('fwFocusBody').onclick=()=>{sceneFocus=true;view.zoom=1;view.panX=view.panY=0;drawScene();};
section.querySelectorAll('[data-fw-view]').forEach(b=>b.onclick=()=>{const name=b.dataset.fwView;if(name==='reset')sceneFocus=false;view={yaw:name==='top'||name==='front'?0:name==='side'?Math.PI/2:Math.PI/4,pitch:name==='top'?Math.PI/2:name==='front'||name==='side'?0:Math.PI/6,zoom:1,panX:0,panY:0};drawScene();});
$('fwCurveAxis').onchange=()=>{curveView=null;hover=null;drawCurve();drawEditor();};
$('fwFitEdit').onclick=()=>{sectionView=null;drawEditor();};
$('fwEditZoomIn').onclick=()=>zoomSection(.78);$('fwEditZoomOut').onclick=()=>zoomSection(1.28);
$('fwEditor').addEventListener('wheel',e=>{
  if(e.altKey&&editPlot){e.preventDefault();zoomSection(Math.exp(Math.max(-.6,Math.min(.6,e.deltaY*.002))),editPlot.inv(...screen(e,e.currentTarget)));}
},{passive:false});
for(const [id,kind] of [['Map','map'],['Curve','curve']]){
  $('fw'+id+'ZoomIn').onclick=()=>plotZoom(kind,.78);$('fw'+id+'ZoomOut').onclick=()=>plotZoom(kind,1.28);
}
$('fwResultStation').oninput=e=>markCurveStation(+e.target.value);
function syncCameraSliders(){
  $('fwSceneTurn').value=Math.atan2(Math.sin(view.yaw),Math.cos(view.yaw))*180/Math.PI;
  $('fwSceneTilt').value=view.pitch*180/Math.PI;$('fwSceneZoom').value=view.zoom;
}
for(const [id,k,scale] of [['fwSceneTurn','yaw',Math.PI/180],['fwSceneTilt','pitch',Math.PI/180],['fwSceneZoom','zoom',1]]){
  $(id).oninput=e=>{view[k]=+e.target.value*scale;drawScene();};
}
$('fwSlice').addEventListener('wheel',e=>{
  if(!e.altKey)return;
  e.preventDefault();
  const slider=$('fwSliceY');slider.value=+slider.value+Math.sign(e.deltaY)*(+slider.step||1);drawSlice();
},{passive:false});
$('fwFitMap').onclick=()=>{mapView=null;surfaceView={yaw:-.55,pitch:.65,zoom:1};drawMap();};$('fwFitCurve').onclick=()=>{curveView=null;drawCurve();};
section.querySelectorAll('[data-fw-fullscreen]').forEach(b=>b.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $(b.dataset.fwFullscreen).requestFullscreen();}catch(e){notify('浏览器未允许全屏，可使用独立工作区。');}});document.addEventListener('fullscreenchange',()=>setTimeout(render,60));
window.addEventListener('keydown',e=>{if((document.body.dataset.atlas&&document.body.dataset.atlas!=='forward')||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);}if(e.key==='Escape'&&drawing)toggleDraw(false);if(e.key==='Enter'&&drawing){e.preventDefault();finishDraw();}});
function download(content,name,type='text/plain;charset=utf-8'){const blob=content instanceof Blob?content:new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
$('fwSave').onclick=()=>download(JSON.stringify({...state,field:state.field||P.defaultField,bodies:state.bodies.map(b=>({...b,chi:P.susceptibility(b)}))},null,2),'gravity-magnetic-model.json','application/json');$('fwImport').onclick=()=>$('fwFile').click();$('fwFile').onchange=async()=>{const file=$('fwFile').files[0];if(!file)return;try{if(file.size>2e6)throw Error('模型 JSON 不能超过 2 MB。');const n=JSON.parse(await file.text());P.validate(n);if(commit(n,'模型已导入。')){selected=0;sync();render();}}catch(e){notify('导入失败：'+e.message);}$('fwFile').value='';};
function fieldText(s){
  const f=s.field||P.defaultField;
  return 'F='+f.strength+' nT, I='+f.inclination+'°, D='+f.declination+'°';
}
// Use physical observation coordinates, regardless of the displayed axis or zoom.
for(const button of datButtons){
  const key=button.dataset.profileDat;
  const gravity=key==='g';
  button.title=gravity?'x (m)  z (m)  g_z (mGal)':key==='rtp'?'x (m)  z (m)  化极 RTP (nT)':'x (m)  z (m)  原始 ΔT (nT)';
  button.onclick=()=>{
    if(!result||button.disabled)return;
    const rows=result.profile.map(p=>[p.x,p.z,p[key]].join('\t'));
    download(rows.join('\r\n')+'\r\n',gravity?'grav.dat':key==='rtp'?'mag_rtp.dat':'mag.dat');
  };
}
function csv(points){const escape=v=>'"'+String(v).replaceAll('"','""')+'"',s=result.settings,meta='# '+result.method+'; '+fieldText(s)+(s.linear?'; rho=a*kappa+b; a='+s.linear.a+'; b='+s.linear.b+'; kappa0_SI='+P.backgroundKappa(s)+'; rho0_g_cm3='+s.background:'')+'; delta_chi_SI='+s.bodies.map(P.susceptibility).join('|')+'; density=g/cm3; output=mGal,nT; z=depth-positive-down; noise_percent='+s.noise+'; seed='+s.seed+(s.reliefDatum===undefined?'':'; relief_datum_z_m='+s.reliefDatum+'; background_g_cm3='+s.background);return '\uFEFF'+meta+'\n'+['x_m','y_m','z_m','distance_m','gz_mGal','clean_gz_mGal',...s.bodies.map(b=>b.name+'_mGal'),...(s.reliefDatum===undefined?[]:['geology_mGal','terrain_mGal']),...(s.terrain||s.stations?['station_elevation_m','surface_z_m']:[]),'dt_nT','clean_dt_nT',...s.bodies.map(b=>b.name+'_nT'),'rtp_nT','clean_rtp_nT',...s.bodies.map(b=>b.name+'_rtp_nT')].map(escape).join(',')+'\n'+points.map(p=>[p.x,p.y,p.z,p.d??'',p.g,p.clean,...p.by,...(p.terrainGz===undefined?[]:[p.geology,p.terrainGz]),...(s.terrain||s.stations?[-p.z,s.terrain?P.groundAt(s.terrain.points,p.x):0]:[]),p.dt,p.cleanDt,...p.magBy,p.rtp,p.cleanRtp,...p.rtpBy].join(',')).join('\n');}
$('fwContinueMap').onclick=$('fwContinue').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  if($('fwContinue').disabled)return;
  location.hash='continuation='+(result.map.length?mapField:$('jsMode')?.value==='rtp'?'rtp':'g');
};
$('fwInvertProfile').onclick=()=>{
  const rows=result.profile.map(p=>[p.d,p.z,p.g-(p.terrainGz??0),p.geology??p.clean,p.dt,p.cleanDt]);
  const transfer={rows,model:result.settings};
  LabShell.sendInversion(transfer);
};
$('fwInvertMap').onclick=()=>{
  if(!result?.map.length||$('fwInvertMap').disabled)return;
  const {nx,field=P.defaultField}=result.settings;
  const points=result.map.map(({x,y,z,g,dt,rtp})=>({x,y,z,g,dt,rtp}));
  LabShell.sendInversion({volume:true,nx,points,field,model:result.settings,key:mapField,source:'三维正演 · 含所设噪声'});
};
$('fwCSV').onclick=()=>result&&download(csv(result.profile),'gravity-magnetic-profile.csv','text/csv;charset=utf-8');$('fwMapCSV').onclick=()=>result&&download(csv(result.map),'gravity-magnetic-grid.csv','text/csv;charset=utf-8');
function png(canvas,name){canvas.toBlob(blob=>blob&&download(blob,name,'image/png'));}
$('fwScenePNG').onclick=()=>{drawScene();png($('fwScene'),'gravity-model-3d.png');};
// Render the paired figure at a fixed print scale, independent of screen width.
function exportPair(){
  if(!result||result.settings.dimension!==2||$('fwPNG').disabled)return;
  const s=result.settings,ids=['fwCurve','fwMagCurve','fwDensityModel','fwChiModel'];
  const oldCursor=cursorIndex;
  try{
    cursorIndex=null;
    for(const id of ids){
      const size=$(id).dataset;
      size.exportWidth=600;size.exportHeight=id.endsWith('Model')?324:235;
      size.exportScale=2;
    }
    drawCurve();
    const sheet=document.createElement('canvas');
    sheet.width=2580;sheet.height=1556;
    const c=sheet.getContext('2d');
    c.scale(2,2);
    c.fillStyle='#fff';c.fillRect(0,0,1290,778);
    c.fillStyle='#162d40';c.font='bold 23px Microsoft YaHei';
    c.fillText(s.title||'二维重磁正演剖面',34,40,890);
    c.font='13px Microsoft YaHei';c.fillStyle='#415b6e';
    c.fillText((s.terrain?s.terrain.name+'   /   ':'')+result.profile.length+' 个测点   /   '+result.method+
      '   /   背景密度 '+s.background+' g/cm³   /   '+fieldText(s),35,69,1170);
    c.textAlign='right';c.fillText(westward(s)?'沿 x 减小方向读图':'二维剖面',1250,39);
    c.textAlign='left';
    c.fillStyle='#dde5e8';c.fillRect(645,92,1,626);
    ['重力正演','磁法正演'].forEach((caption,i)=>{
      const x=34+i*622;
      c.fillStyle=i?'#007c83':'#c42d3c';c.fillRect(x+4,91,5,21);
      c.font='bold 17px Microsoft YaHei';c.fillStyle='#192e43';c.fillText(caption,x+19,108);
      c.fillStyle='#506578';c.font='13px Microsoft YaHei';
      c.fillText(i?(magMode==='dt'?'总场磁异常与磁化率差模型':(magMode==='compare'?'原始与化极对比':'化极磁异常')+' · 垂直感应磁化 I = 90°，D = 0°'):'垂向重力异常与密度差模型',x+108,107);
      c.drawImage($(ids[i]),x,121,600,235);
      c.drawImage($(ids[i+2]),x,379,600,324);
    });
    c.fillStyle='#d5dfe6';c.fillRect(34,719,1220,1);
    c.font='12px Microsoft YaHei';c.fillStyle='#485f70';
    c.fillText('z 向下为正。蓝色表示负差，红色表示正差。'+(s.terrain?'地表沿原始节点绘制。':'')+(P.sectionRange(s).y0<0?'地下图中的灰色虚线为 z = 0 m。':''),36,748);
    c.textAlign='right';
    c.fillText('感应磁化   /   噪声 '+s.noise+'%   /   '+($('fwContributions').checked?'含分体曲线':'合成异常'),1253,748);
    png(sheet,'重磁正演_双列剖面.png');
  }finally{
    cursorIndex=oldCursor;
    for(const id of ids){
      const size=$(id).dataset;
      delete size.exportWidth;delete size.exportHeight;delete size.exportScale;
    }
    drawCurve();
  }
}
$('fwPairPNG').onclick=exportPair;
$('fwPNG').onclick=()=>{if(!result)return;if(state.dimension===2)return exportPair();for(const [id,w,h]of [['fwMagCurve',1500,400],['fwCurve',1500,450],['fwEditor',state.dimension===3?735:1500,450],['fwMap',735,450],['fwScene',735,370],['fwSlice',735,370]]){$(id).dataset.exportWidth=w;$(id).dataset.exportHeight=h;}render();const c=document.createElement('canvas');c.width=1600;c.height=state.dimension===3?1910:1510;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.fillStyle='#192735';g.font='25px Microsoft YaHei';g.fillText(state.title||'重磁正演 · 总场磁异常与垂向重力异常',55,48);g.font='15px Microsoft YaHei';g.fillText(result.method+' · 背景密度 '+state.background+' g/cm³ · 观测离地 '+state.obsHeight+' m'+(state.terrain||state.stations?' · '+P.profileStations(state).length+' 个测点':''),55,78);g.fillText(fieldText(state),680,78);g.drawImage($('fwMagCurve'),50,100,1500,400);g.translate(0,410);g.drawImage($('fwCurve'),50,100,1500,450);
if(state.reliefDatum!==undefined)g.fillText('地形基准 z = '+state.reliefDatum+' m',1080,78-410);
{
  g.font='13px Microsoft YaHei';
  let x=112;
  for(const entry of $('fwCurveLegend').children){
    const title=entry.textContent,w=g.measureText(title).width;
    if(x+w>1535)break;
    g.fillStyle=entry.firstChild.style.background;
    g.fillRect(x,554,16,2);
    g.fillStyle='#192735';
    g.fillText(title,x+22,559);
    x+=w+42;
  }
}
g.drawImage($('fwEditor'),50,570,state.dimension===3?735:1500,450);if(state.dimension===3){g.drawImage($('fwMap'),810,570,735,450);g.drawImage($('fwScene'),50,1040,735,370);g.drawImage($('fwSlice'),810,1040,735,370);}g.translate(0,-410);g.fillStyle='#586574';g.font='13px Microsoft YaHei';g.fillText('x east / y north / z depth (m) · g_z downward (mGal) · induced ΔT (nT) · Δχ (SI) · noise '+state.noise+'% seed '+state.seed,55,c.height-48);const geometryNote=state.events?.some(e=>e.enabled)?'地质事件（执行顺序） · '+state.events.filter(e=>e.enabled).map(e=>e.name).join(' → '):state.fault?'断层右盘垂直下落 '+state.fault.downthrow+' m · 深紫虚线为断层 · 密度差见岩性带':state.bodies.filter(b=>b.enabled).map(b=>b.name+' ρ='+b.rho+' Δχ='+P.susceptibility(b)).join(' / ');
g.fillText(geometryNote,55,c.height-23);png(c,'gravity-magnetic-forward.png');for(const id of ['fwMagCurve','fwCurve','fwEditor','fwMap','fwScene','fwSlice']){delete $(id).dataset.exportWidth;delete $(id).dataset.exportHeight;}render();};
$('fwMatlab').onclick=async()=>{
  try{
    let runtime=window.ForwardMatlabSource;
    if(!runtime){
      const response=await fetch('matlab/gravity_forward_studio.m');
      if(!response.ok)throw Error();
      runtime=await response.text();
    }
    const model=P.matlabModel(result.settings);
    const chunks=JSON.stringify(model).match(/.{1,1400}/gu).map(s=>"    '"+s.replaceAll("'","''")+"' ...");
    const script=[
      '% Exported model, run in MATLAB R2018b or later.',
      '% The geometry already includes terrain clipping and enabled geological events.',
      'json = [ ...',...chunks,'];',
      'model = jsondecode(json);','gravity_forward_studio(model);','',runtime
    ].join('\n');
    download(script,'gravity_model_run.m');
    $('fwExportNote').textContent='已导出自带函数的 MATLAB 脚本，可直接运行。';
  }catch{
    download(JSON.stringify(state,null,2),'gravity-model.json','application/json');
    $('fwExportNote').textContent='已保存 JSON，请使用网页打开该模型。';
  }
};
const bodyRanges=[],settingsRanges=[],profileRanges=[];
function bindSliders(group,configuration,reader,writer){
  for(const [id,bounds] of Object.entries(configuration)){
    group.push(window.ForwardRange.attach(id,bounds,()=>previewForm(reader),()=>{
      // Keyboard number entry still supports the explicit Apply button.
      if(document.activeElement?.id===id+'Slider'||$(''+id+'Slider').dataset.scrubbing==='true')settleForm(writer);
    }));
  }
}
const depthSpan=()=>{const r=P.sectionRange(state);return Math.max(10,r.y1-r.y0);};
const xLimits=()=>{const r=P.sectionRange(state);return [r.x0,r.x1,'any'];};
const zLimits=()=>{const r=P.sectionRange(state);return [r.y0,r.y1,'any'];};
bindSliders(bodyRanges,{
  fwRho:()=>[0,10,.05],fwX:xLimits,fwZ:zLimits,fwSx:()=>[1,state.domain.width,'any'],
  fwSz:()=>[1,depthSpan(),'any'],fwY:()=>[0,state.domain.north,'any'],fwSy:()=>[1,state.domain.north,'any'],
  fwYaw:()=>[-180,180,1]
},readBodyModel,applyBody);
bindSliders(settingsRanges,{
  fwWidth:()=>[1,Math.min(20000,2*state.domain.width),'any'],
  fwDepth:()=>[+($('fwDepth').min||1),P.sectionRange(state).y0+2*depthSpan(),'any'],
  fwLeftX:()=>{const {x0}=P.sectionRange(state);return [x0-state.domain.width,x0+state.domain.width,'any'];},
  fwNorth:()=>[100,Math.min(20000,state.domain.north*2),'any'],
  fwHeight:()=>[0,depthSpan()/2,'any'],fwNoise:()=>[0,50,.1]
},readSettingsModel,applySettings);
bindSliders(profileRanges,{
  fwX1:xLimits,fwX2:xLimits,fwY1:()=>[0,state.domain.north,'any'],fwY2:()=>[0,state.domain.north,'any'],fwNProfile:()=>[2,501,1]
},readProfileModel,applyProfile);
const contrastSlider=window.ForwardRange.attach('fwDeltaRhoEditor',()=>[-Math.min(2,state.background),Math.min(2,10-state.background),.01],
  ()=>{if(drawing){drawEditor();return;}previewForm(()=>{
    const model=copy(state);if(!model.bodies[selected])return null;
    model.bodies[selected].rho=readEditorDensity();return model;
  });},()=>{
    if(!drawing&&$('fwDeltaRhoEditorSlider').dataset.scrubbing==='true')settleForm(applyEditorDensity);
  });
const magneticRanges=[['fwChi',[-.05,.2,.0001]],['fwStrength',[0,80000,100]],
  ['fwInclination',[-90,90,1]],['fwDeclination',[-180,180,1]]].map(([id,limits])=>{
    $(id).addEventListener('keydown',e=>{if(e.key==='Enter')applyMagnetic();});
    return window.ForwardRange.attach(id,()=>limits,null,()=>{
      if($(id+'Slider').dataset.scrubbing==='true')applyMagnetic();
    });
  });
const bedRanges=[window.ForwardRange.attach('fwLayerTuneDensity',()=>[-Math.min(3,state.background),Math.min(3,10-state.background),.01],()=>adjustBed('density')),
  window.ForwardRange.attach('fwLayerTuneThickness',()=>[.1,depthSpan(),'any'],()=>adjustBed('thickness'))];
$('fwLayerTuneSelect').onchange=syncBedSliders;
const layerRanges=[['fwLayerX1',xLimits],['fwLayerX2',xLimits],['fwLayerDip',()=>[-85,85,.5]],['fwLayerBurial',()=>[1,depthSpan(),'any']]].map(([id,bounds])=>window.ForwardRange.attach(id,bounds,()=>{$('fwPreviewLayers').checked=true;drawEditor();}));
for(const id of ['fwContacts','fwContactBeds','fwHorizonText','fwHorizonBeds','fwLayerBeds','fwPreviewLayers'])$(id).addEventListener('input',()=>{syncBedSliders();drawEditor();});
const backgroundSlider=window.ForwardRange.attach('fwBackground',()=>[0,10,.05],()=>previewForm(()=>({...copy(state),background:num('fwBackground')})));
function syncMainSliders(){[...magneticRanges,...bodyRanges,...settingsRanges,...profileRanges,...layerRanges,contrastSlider,backgroundSlider].forEach(control=>control.sync());syncBedSliders();}

if(window.LabShell)LabShell.bind('forward',{enter:render,resize:render,leave:groundEditor.close});
else window.addEventListener('resize',render);
try{const saved=localStorage.getItem('gravity-forward-v1');if(saved){const n=JSON.parse(saved);P.validate(n);state=n;}else{state=T.example('board');$('fwSnap').checked=false;}}catch{}
try{for(const [dimension,model] of JSON.parse(localStorage.getItem('gravity-forward-dimensions')||'[]')){P.validate(model);if(dimension===model.dimension)parked.set(dimension,model);}}catch{}
const experiment=new URLSearchParams(location.search);
const topoCase=experiment.get('topo');if(['board','bodies','layers'].includes(topoCase)){state=T.example(topoCase);$('fwSnap').checked=false;$('fwTerrainSettings').open=topoCase==='layers';}if(experiment.has('experiment')&&window.RegularBodies?.cases.some(c=>c.id===experiment.get('experiment'))){state=window.RegularBodies.model(experiment.get('experiment'),experiment.get('dimension')==='2'?2:3);}
if(experiment.has('comparison')){try{const n=JSON.parse(localStorage.getItem('gravity-comparison-import'));P.validate(n);state=n;}catch{notify('未找到对比模型，请从对比图册重新打开。');}}
function linearBoard(){
  const model=T.example('board');
  model.linear={a:5,b:2.5};
  return P.linkProperties(model,'chi');
}
if(topoCase==='board'&&experiment.get('linear')==='1'){
  state=linearBoard();
  $('fwLinear').open=true;
}
jointStudio=window.mountJointStudio?.({model:()=>state,result:()=>result,selected:()=>selected,
  select:i=>{selected=i;sync();render();},groundEditor,commit,render,download});
sync();render();calculate();
if(topoCase==='board'&&location.hash==='#fwCurveCard')requestAnimationFrame(showResults);
return {getState:()=>copy(state),getResult:()=>result,getSceneInfo:()=>({origin:sceneOrigin(),frame:lastSceneCamera?.frame,vectors:lastSceneCamera?.vectors,view:{...view},focused:sceneFocus}),render,calculate,load:n=>commit(copy(n)),select:i=>{selected=i;sync();render();}};
})();
