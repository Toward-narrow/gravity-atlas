'use strict';
document.querySelector('main').insertAdjacentHTML('beforeend',
`<section class="inversion-lab" id="inversionLab" aria-label="重磁反演">
    <div class="fw-heading">
      <div>
        <h1>重磁<em>反演</em></h1>
        <div id="inv-modes" class="fw-segment"><button id="inv-lineMode" aria-pressed="true">二维剖面</button><button id="inv-mapMode" aria-pressed="false">三维测网</button></div><button id="inv-current" hidden>载入当前正演</button>
      </div>
      <div class="page-actions" id="inv-lineActions">
        <button id="inv-add">＋ 选择文件</button>
        <dialog id="inv-files">
          <h2>选择反演数据</h2>
          <p>可导入一个双通道 CSV、一个正演模型 JSON，或分别指定三列 DAT。DAT 依次为 x、z、异常值，距离单位 m，z 向下为正。</p>
          <label class="button" for="inv-upload">打开剖面 CSV 或模型 JSON</label>
          <input id="inv-upload" type="file" accept=".json,.csv,.tsv,.txt,text/csv,text/plain" class="sr-only">
          <hr>
          <label>重力 g_z · mGal<input id="inv-gravFile" type="file" accept=".txt,.dat,.csv"></label>
          <label>磁异常 ΔT · nT<input id="inv-magFile" type="file" accept=".txt,.dat,.csv"></label>
          <label>配套模型<select id="inv-pairedModel"><option value="">不使用参考模型</option><option value="layer">六体双断层 · 含标志层</option><option value="bare">六体双断层 · 无标志层</option></select></label>
          <p>可以单选一个通道。选择配套模型会校验站位，使用其地磁方向和物性关系。观测值始终取自文件。</p>
          <p id="inv-fileWarning" role="alert"></p>
          <div class="page-actions"><button id="inv-cancelFile">取消</button><button id="inv-readDat" class="fw-primary">使用所选测点</button></div>
        </dialog>
        <button id="inv-export" class="button">导出对照 CSV</button><button id="inv-mesh" class="button" disabled>物性网格 CSV</button>
      </div>
    </div>

    <div id="inv-transferError" role="alert" hidden></div>
    <div id="inv-volume" hidden></div>
    <div id="inv-line">
    <section class="panel inversion-controls" aria-label="剖面与求解设置">
      <label>数据来源
        <select id="inv-source">
          <option value="layer">六体双断层 · 含标志层</option>
          <option value="bare">六体双断层 · 无标志层</option>
          <option value="plate">斜磁化板体 · 磁法</option>
          <option value="bodies">双异常体 · 重磁</option>
          <option value="imported" hidden>导入剖面</option>
        </select>
      </label>
      <label>参与求解的数据<select id="inv-input"><option value="both">重力 + 磁法</option><option value="grav">仅重力 g_z</option><option value="mag">仅磁法 ΔT</option></select></label>
      <fieldset id="inv-directions" class="directions">
        <legend>剖面内倾角（向下为正）</legend>
        <label><span>地磁 I</span><input id="inv-fieldAngle" type="number" min="-90" max="90" value="65" step="any" aria-label="地磁倾角 I（度）">°</label>
        <label><span>磁化 J</span><input id="inv-magAngle" type="number" min="-90" max="90" value="85" step="any" aria-label="磁化倾角 J（度）">°</label>
      </fieldset>
      <label>合成噪声 / % <input id="inv-noise" type="number" min="0" max="15" value="0" step=".25"></label>
      <label><span id="inv-depthLabel">网格底深 / m</span><input id="inv-depth" type="number" min="1" step="any" value="500"></label>
      <label>正则强度 <input id="inv-strength" type="number" min=".002" max=".3" step=".001" value=".035"></label>
      <button id="inv-run" class="fw-primary">计算反演</button>
      <p id="inv-qc" class="inv-qc"></p>
      <p class="status" id="inv-status" role="status"></p>
      <p class="status error" id="inv-error" role="alert" hidden></p>
    </section>

    <section class="panel model-card" id="inv-modelComparison" aria-labelledby="inv-modelHeading">
      <div class="card-heading">
        <h2 id="inv-modelHeading">二维反演结果</h2>
        <div class="fw-segment" id="inv-property"><button data-show="grav">密度差</button><button data-show="mag">磁化强度差</button></div>
        <div id="inv-methods" class="fw-segment"></div>
        <div id="inv-colorScale" class="color-scale"></div>
      </div>
      <div id="inv-highlights"></div>
      <div class="model-tools" id="inv-modelTools" role="group" aria-label="统一剖面显示" hidden>
        <label><span>显示底界 / m</span><input id="inv-viewDepth" type="number" step="any" placeholder="自动"></label>
        <label><span id="inv-viewLimitLabel">色标 ±</span><input id="inv-viewLimit" type="number" step="any" min="0" placeholder="自动"></label>
        <label><input id="inv-targets" type="checkbox" checked> 标记异常中心</label>
        <label id="inv-outlineLabel"><input id="inv-showOutline" type="checkbox"> 叠加正演边界</label>
        <label id="inv-diffLabel"><input id="inv-diff" type="checkbox"> 显示物性差值图</label>
        <label id="inv-focusCompareLabel"><input type="checkbox" id="inv-focusCompare"> 对比上版边界解</label>
        <label id="inv-intactLabel"><input type="checkbox" id="inv-intact"> 对比不切分解</label>
        <label id="inv-cutLinesLabel"><input type="checkbox" id="inv-cutLines" checked> 拟合断面</label>
        <label id="inv-beforeLabel"><input id="inv-before" type="checkbox"> 并排看上一版同源解</label>
        <label><input id="inv-all" type="checkbox"> 并排看所有解</label>
        <button id="inv-resetModelView" type="button">恢复自动范围</button>
        <button id="inv-modelImage" type="button">保存模型对照 PNG</button>
      </div>
      <div class="model-grid" id="inv-models"></div>
      <p class="model-readout" id="inv-modelReadout" hidden></p>
      <p id="inv-modelNote"></p>
      <p id="inv-boundaryIssue" hidden></p>
      <section id="inv-evidence" hidden>
        <div class="inv-review-head">
          <h3>局部错断检验</h3>
          <span id="inv-reduction"></span>
          <button id="inv-hold">五组留站复核</button><button id="inv-wide">查看全剖面</button>
          <button id="inv-planeCSV">导出断面参数</button>
        </div>
        <div id="inv-planeList"></div>
        <p id="inv-planeHint"></p>
        <p id="inv-holdStatus" role="status"></p>
      </section>
      <div id="inv-screen" hidden>
        <div class="inv-review-head">
          <h3>断层候选带 <small>仅用重磁观测</small></h3>
          <label><input type="checkbox" id="inv-zones" checked> 图上标记</label>
          <label>错移指标 ≥ <input id="inv-cut" type="range" min="0.3" max="2.5" step=".05" value=".8"><output id="inv-cutLabel"></output></label>
          <button id="inv-repeat">抽站复核</button><button id="inv-zoneCSV">导出候选指标</button>
        </div>
        <div id="inv-zoneList"></div>
        <p id="inv-repeatNote" role="status"></p>
        <p id="inv-coupling"></p>
        <p>橙色标记表示局部形状突变。位置取异常体的拟合中轴，不能据此确定断层面、倾角或断距。倾斜岩体与物性变化也可能产生相似信号。</p>
      </div>
      <div id="inv-review">
        <div class="inv-review-head"><h3>异常体对照</h3>
          <label>提取阈值 <input type="range" min="10" max="65" step="1" value="25" id="inv-threshold"><output id="inv-level">25%</output></label>
          <button id="inv-bodyCSV">导出识别表</button>
        </div>
        <p id="inv-matchNote"></p>
        <div class="table-wrap"><table id="inv-bodies"></table></div>
        <div id="inv-faults" hidden>
          <div class="inv-review-head"><h3>双断层参数检验</h3><button id="inv-testFaults">按断前模型拟合断层</button></div>
          <p>独立试验采用断前多边形及物性，假设两条正断层倾角为 +65° 与 −65°、中间下降。仅拟合 z = 0 处的 x 与垂直断距，不能据此证明仅凭重磁数据就能确定断层。</p>
          <div id="inv-faultResult" role="status"></div>
        </div>
      </div>
      <details id="inv-residualTable"><summary>查看全部回算误差</summary>
      <div class="table-wrap">
        <table>
          <caption>同一批测点上的拟合误差</caption>
          <thead><tr><th scope="col">曲线</th><th scope="col">RMSE</th><th scope="col">RMSE / 峰峰值</th><th scope="col">平均残差</th></tr></thead>
          <tbody id="inv-metrics"></tbody>
        </table>
      </div></details>
    </section>

    <section class="comparison" aria-label="剖面及切线解读">
      <article class="panel profile-card">
        <div class="card-heading">
          <div><h2>剖面与回算</h2><p id="inv-dataSummary"></p><button id="inv-modelJump" type="button" class="model-jump" hidden>看地下剖面对照 ↓</button></div>
          <div class="fw-segment" id="inv-channel" role="group" aria-label="异常分量">
            <button type="button" data-channel="mag" aria-pressed="true">磁异常 ΔT</button>
            <button type="button" data-channel="grav" aria-pressed="false">重力 g<sub>z</sub></button>
          </div>
        </div>
        <div id="inv-scores" class="inv-scores"></div>
        <div class="legend" id="inv-curveLegend" aria-label="曲线显隐"></div>
        <canvas id="inv-profile" tabindex="0" aria-label="观测、参考正演与回算剖面。沿剖面移动鼠标或按方向键查看数值。"></canvas>
        <canvas id="inv-residual" aria-label="各条回算曲线相对于观测的残差"></canvas>
        <p id="inv-readout" class="readout"></p>
        <div class="plot-actions">
          <label id="inv-markControl"><input id="inv-mark" type="checkbox" checked> 显示切线和特征线段</label>
          <button type="button" class="button" id="inv-zoom">聚焦三个特征点</button>
          <button type="button" class="button" id="inv-image">保存剖面 PNG</button>
        </div>
      </article>

      <aside class="panel tangent-card" id="inv-tangentCard">
        <div class="card-heading">
          <div><h2>切线拐点法</h2><p>斜磁化 · 直立二度板 · 向下无限延深</p></div>
        </div>
        <div id="inv-tangentControls">
          <section class="step">
            <h3><span>1</span> 选峰值与两侧拐点</h3>
            <div class="step-tools">
              <button id="inv-automatic" class="button">自动取点</button>
              <label>平滑窗
                <select id="inv-smoothing"><option value="1">3 点</option><option value="2">5 点</option><option value="4">9 点</option><option value="8">17 点</option></select>
              </label>
            </div>
            <div class="pickers" id="inv-pickers">
              <button type="button" data-pick="0" aria-pressed="false">G₁ <strong>—</strong></button>
              <button type="button" data-pick="1" aria-pressed="false">峰值 <strong>—</strong></button>
              <button type="button" data-pick="2" aria-pressed="false">G₄ <strong>—</strong></button>
            </div>
            <p class="hint">拖动图上圆点，或选中上方点名再点曲线；方向键可微调。</p>
          </section>
          <section class="step">
            <h3><span>2</span> 用距离比查系数</h3>
            <p id="inv-ratio" class="ratio"></p>
            <canvas id="inv-nomogram" aria-label="当前剖面内倾角生成的数值列线图"></canvas>
            <div class="nomogram-legend"><span>Kₕ</span><span>Kᵦ</span><span>Kₘ ÷ 100</span></div>
            <p class="hint">曲线按当前 I、J 和 b/h = 0.15～8 计算。Kₘ 用 nT/(A/m)。</p>
            <label id="inv-branchLabel" hidden>选择宽深比分支 <select id="inv-branch"></select></label>
          </section>
          <section class="step">
            <h3><span>3</span> 估算板体参数</h3>
            <p class="hint">h = (xG₄ − xG₁)/Kₕ，b = (xG₄ − xG₁)/Kᵦ，Mₛ = (ΔT峰 − ΔTG₄)/Kₘ</p>
            <div id="inv-tangentValues" class="values"></div>
            <p class="hint" id="inv-tangentNote" role="status"></p>
          </section>
        </div>
      </aside>
    </section>

    </div>
    <details class="panel methods">
      <summary>反演方法、输入格式与解释限制</summary>
      <p>聚焦错断联合解仅使用观测站位、重力与磁异常。先从聚焦网格提取紧凑体，按相近面积及宽厚比约束轮廓，再试拟合每个体内部的局部直线切分。允许两个分块沿该直线相对滑动。位置、倾向、倾角、垂直错移和物性同时求解。正则化从强到弱，倾角与断距存在权衡。标注线仅表示局部解释，不能确定断层的延深和贯通关系。</p>
      <p>初筛要求垂直错移至少为半厚的 55%。依次撤去候选并重新拟合全部其余参数，只有重力和磁异常各自误差均增加、联合归一化 RMS 增加至少 10%、正则化目标变差且最终错移达到半厚 45% 才保留。另以全部不切分的紧凑体解对照。误差增幅不代表断层概率，弱错断、只错开边缘的断层可能漏检。x₀ 为外推到原坐标 z = 0 的位置。</p>
      <p>边界联合解只读取 x、z、重力与磁异常。先从等效源拟合两场的有效比例及相位，再从聚焦网格自动提取紧凑体，按两场各自的均方根归一，用阻尼最小二乘联合优化位置、尺寸、物性、倾斜、弯曲、展宽与错移。拟合使用连续多边形，显示和导出使用 240 × 96 单元中心采样。此解假定同源且有效比例统一，磁化强度为等效值，有已知投影时仅在显示和导出时换算。方向输入用于常规解。独立约束不足或拟合不佳时保留网格方法。</p>
      <p>错移指标为中轴双曲正切项的绝对系数乘以宽厚比，默认门槛 0.80，数值不代表概率。候选按从左到右编号，和物性分区阈值独立。六体对照按 1 m 像素比较浅体同号交并比及双向最近同号边界的平均距离。参数在这两组合成数据上调过，断层数量与位置未作为求解输入。无标志层或只存在一条断层时也可能误报或漏检。</p>
      <p>线性同源联合解仅用于有明确 ρ = aκ + b 关系的标准二维模型，使用 72 × 24 随地形网格。将两场按去均值后的均方根分别归一化，按地磁场投影与 ΔM = FΔρ / (400πa) 合并灵敏度矩阵，在数据空间作 5 轮深度加权聚焦。合成数据的无量纲阻尼取正则强度 × (1 + 噪声百分数) / 4。差值图按网格中心采样原模型，计算反演值减原值。普通解使用 30 × 14 网格。改变物性关系或磁化方向可能导致同源假设失效。</p>
      <p>提取时以所选解的全局绝对峰值乘阈值，按上下左右同号相邻单元分区，以物性绝对值乘单元面积加权求中心。原模型使用断层作用后的多边形面积重心。六体算例只对六个浅体作同号、水平距离不超过测线长度 5% 的一对一匹配，标志层单独绘制。区数和中心受阈值影响，不能当成唯一的地质解释。</p>
      <p>三维模式按测网横向间隔的整数倍划分长方体，向下分 8 层，首层顶部在观测面以下 0.2 层厚，带正演模型时从观测面与地表中较低的一面起算。用正演页的长方体解析核计算垂向重力或固定方向感应磁化的投影。每轴最多选 21 个实际站点求解，再回算整个测网。正则项约束灵敏度加权后的模型幅值与相邻单元差，稀疏解从平滑解起步，进行 5 轮重加权。</p>
      <p>重力取密度差，磁法取磁化强度差。二维正演直传会按剖面方向投影地磁场，并在换算物性时补偿方向因子的平方。化极场按垂直方向求解。观测和核矩阵逐列去均值，回算时拟合常数背景。残差为回算减观测。较低的 RMSE 只说明拟合较好，深度、边界和幅值仍依赖正则化与测区范围。</p>

      <p>从重磁正演带入模型时，二维采用当前有效几何，三维按实际测线取垂直切片。兼容点核模式显示离散前的剖面，重叠按后列地质体覆盖。地下对照以正演坐标 z 显示，反演网格底深以最深测点为起算面。各列顶部位于该列测线和已知地表最深处的下方，按相对层号施加相邻约束。显示底界与色标仅影响读图。</p>
      <p>切线图沿用课程照片的峰值、两处拐点、切线和特征线段。横轴用两段长度的正比 |xG₄ − x峰| / |xG₁ − x峰|。列线图由给定 I、J 的解析磁异常生成，b 取板顶全宽，Mₛ 为剖面内有效磁化强度。照片建议原教材的角参量 θ ≥ 60°，网页用 I、J 直接定义响应。适合平高程、孤立且两侧拐点清晰的异常。回算按峰值匹配常量背景。<a href="https://mooc1.chaoxing.com/mooc-ans/ztnodedetailcontroller/visitnodedetail?_fromV2_=&amp;_from_=&amp;courseId=201734830&amp;knowledgeId=126898582&amp;rtag=">课程切线法资料</a></p>
      <p>L2 强调空间平滑，IRLS 在二维网格上用重加权近似 L1 小量项。组 Lasso 对同一网格的密度与磁化施加分组稀疏约束，适合两类异常存在共同来源的场景。重磁数据分别按自身振幅与核尺度归一。此页采用无限走向矩形单元、带灵敏度加权、固定剖面内磁化方向的二维实现。<a href="https://doi.org/10.1093/gji/ggz156">混合范数与 IRLS</a> · <a href="https://doi.org/10.1186/s40623-025-02270-1">2025 年组 Lasso 重磁联合反演</a></p>
      <p>三维方法延伸阅读可参考 SimPEG 的三分量磁化矢量反演与交叉梯度重磁联合示例。2026 年的改进交叉熵方法用于共同构造与聚焦，整流流模型则探索三维概率反演，依赖训练模型与计算资源。<a href="https://mirageoscience-geoapps.readthedocs-hosted.com/en/stable/content/applications/grav_mag_inversion.html">SimPEG / geoapps</a> · <a href="https://mirageoscience-simpeg-drivers.readthedocs-hosted.com/en/v0.5.0/case_studies/Forrestania/python_code/joint_grav_mag.html">交叉梯度算例</a> · <a href="https://doi.org/10.1002/nsg.70051">改进交叉熵</a> · <a href="https://arxiv.org/abs/2603.06829">整流流预印本</a></p>
      <p>CSV 距离列 <code>x_m</code> 或 <code>distance_m</code>；观测列 <code>dt_nT</code> 和/或 <code>gz_mGal</code>。可选 <code>z_m</code> 向下为正，网格深度以最深测点为零；<code>clean_dt_nT</code>、<code>clean_gz_mGal</code> 作为对照参考。最多 2001 个测点，数值反演最多抽取 221 个实际站点求解，并逐点回算原剖面。</p>
    </details>
</section>
`);
