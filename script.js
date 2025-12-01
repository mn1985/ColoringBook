document.addEventListener('DOMContentLoaded', () => {
    // ========================================
    // 定数定義
    // ========================================

    // 画像処理の定数
    const IMAGE_PROCESSING = {
        MAX_DIMENSION: 2000,           // 最大画像サイズ（px）
        MAX_FILE_SIZE: 10 * 1024 * 1024, // 最大ファイルサイズ（10MB）
        GAUSSIAN_SIGMA_RATIO: 2,       // ガウシアンブラーのシグマ比率
        GAUSSIAN_KERNEL_MULTIPLIER: 2, // カーネルサイズの計算係数
        DEBOUNCE_DELAY: 100            // デバウンス遅延（ms）
    };

    // グレースケール変換の係数（ITU-R BT.601）
    const GRAYSCALE_WEIGHTS = {
        RED: 0.299,
        GREEN: 0.587,
        BLUE: 0.114
    };

    // ========================================
    // DOM要素の取得
    // ========================================
    const imageUpload = document.getElementById('imageUpload');
    const blurRadiusInput = document.getElementById('blurRadius');
    const blurRadiusVal = document.getElementById('blurRadiusVal');
    const thresholdInput = document.getElementById('threshold');
    const thresholdVal = document.getElementById('thresholdVal');
    const lineOpacityInput = document.getElementById('lineOpacity');
    const lineOpacityVal = document.getElementById('lineOpacityVal');
    const pixelSizeInput = document.getElementById('pixelSize');
    const pixelSizeVal = document.getElementById('pixelSizeVal');
    const dotSizeInput = document.getElementById('dotSize');
    const dotSizeVal = document.getElementById('dotSizeVal');
    const printBtn = document.getElementById('printBtn');
    const downloadBtn = document.getElementById('downloadBtn');
    const canvasContainer = document.getElementById('canvasContainer');
    const outputCanvas = document.getElementById('outputCanvas');
    const processCanvas = document.getElementById('processCanvas');
    const loadingIndicator = document.getElementById('loadingIndicator');
    const errorMessage = document.getElementById('errorMessage');
    const placeholderText = document.querySelector('.placeholder-text');

    const ctx = outputCanvas.getContext('2d');
    const pCtx = processCanvas.getContext('2d');

    // ========================================
    // 状態管理
    // ========================================
    let originalImage = null;
    let debounceTimer = null;

    // ========================================
    // イベントリスナーの設定
    // ========================================
    imageUpload.addEventListener('change', handleImageUpload);

    blurRadiusInput.addEventListener('input', (e) => {
        blurRadiusVal.textContent = e.target.value;
        debouncedProcessImage();
    });

    thresholdInput.addEventListener('input', (e) => {
        thresholdVal.textContent = e.target.value;
        debouncedProcessImage();
    });

    lineOpacityInput.addEventListener('input', (e) => {
        lineOpacityVal.textContent = e.target.value + '%';
        debouncedProcessImage();
    });

    pixelSizeInput.addEventListener('input', (e) => {
        pixelSizeVal.textContent = e.target.value + 'px';
        debouncedProcessImage();
    });

    dotSizeInput.addEventListener('input', (e) => {
        dotSizeVal.textContent = e.target.value + 'px';
        debouncedProcessImage();
    });

    printBtn.addEventListener('click', () => {
        if (!originalImage) {
            showError('印刷する画像がありません。');
            return;
        }
        window.print();
    });

    downloadBtn.addEventListener('click', () => {
        if (!originalImage) {
            showError('保存する画像がありません。');
            return;
        }
        downloadImage();
    });

    // ========================================
    // ヘルパー関数
    // ========================================

    /**
     * ローディング表示を表示
     */
    function showLoading() {
        loadingIndicator.hidden = false;
        errorMessage.hidden = true;
    }

    /**
     * ローディング表示を非表示
     */
    function hideLoading() {
        loadingIndicator.hidden = true;
    }

    /**
     * エラーメッセージを表示
     * @param {string} msg - エラーメッセージ
     * @param {string} hint - 解決のヒント（オプション）
     */
    function showError(msg, hint = '') {
        errorMessage.textContent = msg + (hint ? `\n💡 ${hint}` : '');
        errorMessage.hidden = false;
        // 5秒後に自動で非表示
        setTimeout(() => {
            errorMessage.hidden = true;
        }, 5000);
    }

    /**
     * デバウンス付き画像処理
     */
    function debouncedProcessImage() {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            processImage();
        }, IMAGE_PROCESSING.DEBOUNCE_DELAY);
    }

    /**
     * 画像のアップロード処理
     * @param {Event} e - ファイル選択イベント
     */
    function handleImageUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        // ファイルタイプのチェック
        if (!file.type.startsWith('image/')) {
            showError('画像ファイルを選択してください。', '対応形式: JPG, PNG, GIF など');
            return;
        }

        // ファイルサイズのチェック
        if (file.size > IMAGE_PROCESSING.MAX_FILE_SIZE) {
            const sizeMB = (file.size / 1024 / 1024).toFixed(1);
            const maxMB = (IMAGE_PROCESSING.MAX_FILE_SIZE / 1024 / 1024).toFixed(0);
            showError(
                `ファイルサイズが大きすぎます（${sizeMB}MB）`,
                `${maxMB}MB以下のファイルを選択してください`
            );
            return;
        }

        showLoading();
        const reader = new FileReader();

        reader.onload = (event) => {
            const img = new Image();

            img.onload = () => {
                try {
                    // 画像サイズのチェックとリサイズ
                    const resizedImage = resizeImageIfNeeded(img);
                    originalImage = resizedImage;

                    if (placeholderText) placeholderText.style.display = 'none';
                    processImage();
                } catch (error) {
                    console.error('Processing error:', error);
                    showError('処理中にエラーが発生しました。', '別の画像を試してください');
                } finally {
                    hideLoading();
                }
            };

            img.onerror = () => {
                console.error('Image load error');
                showError('画像の読み込みに失敗しました。', 'ファイルが破損している可能性があります');
                hideLoading();
            };

            img.src = event.target.result;
        };

        reader.onerror = () => {
            console.error('File read error');
            showError('ファイルの読み込みに失敗しました。');
            hideLoading();
        };

        reader.readAsDataURL(file);
    }

    /**
     * 必要に応じて画像をリサイズ
     * @param {HTMLImageElement} img - リサイズする画像
     * @returns {HTMLImageElement} - リサイズ後の画像
     */
    function resizeImageIfNeeded(img) {
        const maxDim = IMAGE_PROCESSING.MAX_DIMENSION;

        // リサイズが不要な場合はそのまま返す
        if (img.width <= maxDim && img.height <= maxDim) {
            return img;
        }

        // アスペクト比を保持してリサイズ
        const aspectRatio = img.width / img.height;
        let newWidth, newHeight;

        if (img.width > img.height) {
            newWidth = maxDim;
            newHeight = maxDim / aspectRatio;
        } else {
            newHeight = maxDim;
            newWidth = maxDim * aspectRatio;
        }

        // リサイズ用の一時Canvas
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = newWidth;
        tempCanvas.height = newHeight;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(img, 0, 0, newWidth, newHeight);

        // 新しいImageオブジェクトを作成
        const resizedImg = new Image();
        resizedImg.src = tempCanvas.toDataURL();

        // ユーザーに通知
        console.log(`画像をリサイズしました: ${img.width}x${img.height} → ${Math.round(newWidth)}x${Math.round(newHeight)}`);

        return resizedImg;
    }

    /**
     * 画像をダウンロード
     */
    function downloadImage() {
        const link = document.createElement('a');
        link.download = 'coloring_book.png';
        link.href = outputCanvas.toDataURL('image/png');
        link.click();
    }

    /**
     * 画像処理のメイン関数
     */
    function processImage() {
        if (!originalImage) return;

        try {
            const w = originalImage.width;
            const h = originalImage.height;

            // Canvasサイズの更新（必要な場合のみ）
            if (outputCanvas.width !== w || outputCanvas.height !== h) {
                outputCanvas.width = w;
                outputCanvas.height = h;
                processCanvas.width = w;
                processCanvas.height = h;
            }

            // 1. 出力Canvasをクリア
            ctx.clearRect(0, 0, w, h);

            // 2. カラーヒントレイヤーを描画（下層）
            drawColorHint(w, h);

            // 3. エッジ検出レイヤーを描画（上層）
            drawEdges(w, h);
        } catch (err) {
            console.error(err);
            showError('画像処理中にエラーが発生しました。', '設定を調整してお試しください');
        }
    }

    /**
     * カラーヒント（ドット）を描画
     * @param {number} w - 画像の幅
     * @param {number} h - 画像の高さ
     */
    function drawColorHint(w, h) {
        const spacing = parseInt(pixelSizeInput.value);
        const dotSize = parseInt(dotSizeInput.value);

        // 処理用Canvasを使用してピクセルデータを読み取り
        pCtx.clearRect(0, 0, w, h);
        pCtx.drawImage(originalImage, 0, 0, w, h);
        const imageData = pCtx.getImageData(0, 0, w, h);
        const data = imageData.data;

        // 処理用Canvasをクリアしてドットを描画
        pCtx.clearRect(0, 0, w, h);

        // 指定された間隔でドットを配置
        for (let y = 0; y < h; y += spacing) {
            for (let x = 0; x < w; x += spacing) {
                const i = (y * w + x) * 4;

                // 境界チェック
                if (i < data.length) {
                    const r = data[i];
                    const g = data[i + 1];
                    const b = data[i + 2];
                    const a = data[i + 3];

                    // 透明でない場合のみドットを描画
                    if (a > 0) {
                        pCtx.fillStyle = `rgb(${r},${g},${b})`;
                        pCtx.beginPath();
                        pCtx.arc(x + dotSize / 2, y + dotSize / 2, dotSize / 2, 0, Math.PI * 2);
                        pCtx.fill();
                    }
                }
            }
        }

        // ドットを出力Canvasに描画
        ctx.save();
        ctx.globalAlpha = 1.0;
        ctx.drawImage(processCanvas, 0, 0);
        ctx.restore();
    }

    /**
     * エッジ検出レイヤーを描画
     * @param {number} w - 画像の幅
     * @param {number} h - 画像の高さ
     */
    function drawEdges(w, h) {
        const threshold = thresholdInput ? parseInt(thresholdInput.value) : 30;
        const opacity = lineOpacityInput ? parseInt(lineOpacityInput.value) / 100 : 1;
        const blurRadius = blurRadiusInput ? parseInt(blurRadiusInput.value) : 0;

        // 透明度が0の場合は描画不要
        if (opacity <= 0) return;

        // 処理用Canvasを使用
        pCtx.clearRect(0, 0, w, h);
        pCtx.drawImage(originalImage, 0, 0, w, h);
        let imageData = pCtx.getImageData(0, 0, w, h);

        // ガウシアンブラーの適用（滑らかさ）
        if (blurRadius > 0) {
            imageData = gaussianBlur(imageData, w, h, blurRadius);
        }

        const data = imageData.data;
        const edgeImageData = new ImageData(w, h);
        const edgeData = edgeImageData.data;

        /**
         * グレースケール値を取得
         * @param {number} i - ピクセルのインデックス
         * @returns {number} - グレースケール値
         */
        const getGray = (i) => {
            if (i < 0 || i >= data.length) return 0;
            return (
                GRAYSCALE_WEIGHTS.RED * data[i] +
                GRAYSCALE_WEIGHTS.GREEN * data[i + 1] +
                GRAYSCALE_WEIGHTS.BLUE * data[i + 2]
            );
        };

        // Sobelフィルタによるエッジ検出
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
                const i = (y * w + x) * 4;

                // 3x3カーネルの周辺ピクセルのインデックス
                const i00 = ((y - 1) * w + (x - 1)) * 4;
                const i01 = ((y - 1) * w + x) * 4;
                const i02 = ((y - 1) * w + (x + 1)) * 4;
                const i10 = (y * w + (x - 1)) * 4;
                const i12 = (y * w + (x + 1)) * 4;
                const i20 = ((y + 1) * w + (x - 1)) * 4;
                const i21 = ((y + 1) * w + x) * 4;
                const i22 = ((y + 1) * w + (x + 1)) * 4;

                // グレースケール値を取得
                const g00 = getGray(i00);
                const g01 = getGray(i01);
                const g02 = getGray(i02);
                const g10 = getGray(i10);
                const g12 = getGray(i12);
                const g20 = getGray(i20);
                const g21 = getGray(i21);
                const g22 = getGray(i22);

                // Sobelオペレータ
                const gx = -g00 + g02 - 2 * g10 + 2 * g12 - g20 + g22;
                const gy = -g00 - 2 * g01 - g02 + g20 + 2 * g21 + g22;

                // 勾配の大きさ
                const mag = Math.sqrt(gx * gx + gy * gy);

                // 閾値を超える場合は黒いエッジとして描画
                if (mag > threshold) {
                    edgeData[i] = 0;     // R
                    edgeData[i + 1] = 0; // G
                    edgeData[i + 2] = 0; // B
                    edgeData[i + 3] = 255; // A
                }
            }
        }

        // エッジを処理用Canvasに描画
        pCtx.clearRect(0, 0, w, h);
        pCtx.putImageData(edgeImageData, 0, 0);

        // エッジを出力Canvasに描画（透明度付き）
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.drawImage(processCanvas, 0, 0);
        ctx.restore();
    }

    // ========================================
    // ガウシアンブラー関連の関数
    // ========================================

    /**
     * ガウシアンカーネルを生成
     * @param {number} sigma - 標準偏差
     * @returns {Float32Array} - 正規化されたカーネル
     */
    function createGaussianKernel(sigma) {
        const kernelSize = 2 * Math.ceil(IMAGE_PROCESSING.GAUSSIAN_KERNEL_MULTIPLIER * sigma) + 1;
        const kernel = new Float32Array(kernelSize);
        const halfKernel = Math.floor(kernelSize / 2);
        let sum = 0;

        // ガウス関数でカーネル値を計算
        for (let i = 0; i < kernelSize; i++) {
            const x = i - halfKernel;
            const val = Math.exp(-(x * x) / (2 * sigma * sigma));
            kernel[i] = val;
            sum += val;
        }

        // カーネルを正規化（合計が1になるように）
        for (let i = 0; i < kernelSize; i++) {
            kernel[i] /= sum;
        }

        return kernel;
    }

    /**
     * ガウシアンブラーを適用
     * @param {ImageData} imageData - 元の画像データ
     * @param {number} w - 画像の幅
     * @param {number} h - 画像の高さ
     * @param {number} radius - ブラー半径
     * @returns {ImageData} - ブラー適用後の画像データ
     */
    function gaussianBlur(imageData, w, h, radius) {
        const data = imageData.data;
        const newImageData = new ImageData(w, h);
        const newData = newImageData.data;

        // シグマを計算
        const sigma = radius / IMAGE_PROCESSING.GAUSSIAN_SIGMA_RATIO;
        if (sigma <= 0) return imageData; // 安全性チェック

        // ガウシアンカーネルを生成
        const kernel = createGaussianKernel(sigma);
        const kernelSize = kernel.length;
        const halfKernel = Math.floor(kernelSize / 2);

        // 一時バッファ（水平パス用）
        const tempData = new Float32Array(data.length);

        // 水平方向のブラー
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let r = 0, g = 0, b = 0, a = 0;

                // カーネルを適用
                for (let k = 0; k < kernelSize; k++) {
                    const kx = x + (k - halfKernel);
                    if (kx >= 0 && kx < w) {
                        const i = (y * w + kx) * 4;
                        const weight = kernel[k];
                        r += data[i] * weight;
                        g += data[i + 1] * weight;
                        b += data[i + 2] * weight;
                        a += data[i + 3] * weight;
                    }
                }

                const i = (y * w + x) * 4;
                tempData[i] = r;
                tempData[i + 1] = g;
                tempData[i + 2] = b;
                tempData[i + 3] = a;
            }
        }

        // 垂直方向のブラー
        for (let x = 0; x < w; x++) {
            for (let y = 0; y < h; y++) {
                let r = 0, g = 0, b = 0, a = 0;

                // カーネルを適用
                for (let k = 0; k < kernelSize; k++) {
                    const ky = y + (k - halfKernel);
                    if (ky >= 0 && ky < h) {
                        const i = (ky * w + x) * 4;
                        const weight = kernel[k];
                        r += tempData[i] * weight;
                        g += tempData[i + 1] * weight;
                        b += tempData[i + 2] * weight;
                        a += tempData[i + 3] * weight;
                    }
                }

                const i = (y * w + x) * 4;
                newData[i] = r;
                newData[i + 1] = g;
                newData[i + 2] = b;
                newData[i + 3] = a;
            }
        }

        return newImageData;
    }
});
