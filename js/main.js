/*!
 * Tetris — classic falling-blocks puzzle game.
 * Rendering / sound / tween engine: CreateJS (EaselJS, SoundJS, TweenJS).
 *
 * Modern ES2022 rewrite of the original 2016 codebase.
 * The class structure and game architecture are unchanged; jQuery has been
 * removed, implicit globals eliminated and several gameplay bugs fixed.
 */
"use strict";

/* ============================== Constants ============================== */

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 1440;
const CANVAS_WIDTH_HALF = CANVAS_WIDTH / 2;
const CANVAS_HEIGHT_HALF = CANVAS_HEIGHT / 2;

/* How much of the canvas border may be cropped away when scaling to fill the screen. */
const EDGEBOARD_X = 50;
const EDGEBOARD_Y = 130;

const FPS = 30;
const FPS_TIME = 1 / FPS;
const PRIMARY_FONT = "cosmic_cuberegular";
const OUTLINE_TEXT = 4;

const STATE_LOADING = 0;
const STATE_MENU = 1;
const STATE_GAME = 3;

const ON_MOUSE_DOWN = 0;
const ON_MOUSE_UP = 1;

const LEFT = 0;
const RIGHT = 1;
const UP = 2;
const DOWN = 3;

const GRID_X = 10;
const GRID_Y = 20;
const GRID_X_HALF = Math.floor(GRID_X / 2);
const CELL_SIZE = 50;
const CELL_OFFSET = { x: -9, y: -9 };
const START_GRID_X = CANVAS_WIDTH_HALF - CELL_SIZE * GRID_X_HALF - 2.35 * EDGEBOARD_X;
const START_GRID_Y = CANVAS_HEIGHT_HALF - GRID_Y * GRID_Y;
const SHOW_CELL = false;

const TIME_REFRESH_DIRECTION = 0.2; /* seconds between horizontal auto-repeats */
const CELL_DESTROY_MS = 15;
const DELAY_CELL_DESTROY_MS = 20;
const DELAY_LINE_DOWN = 10;
const LINE_DOWN_TIME = 40;

/* Tetromino shapes: T, J, L, S, Z, I, O */
const BLOCKS_TYPE = [
    [[0, 1, 0],
     [1, 1, 1]],
    [[0, 0, 1],
     [1, 1, 1]],
    [[1, 0, 0],
     [1, 1, 1]],
    [[0, 1, 1],
     [1, 1, 0]],
    [[1, 1, 0],
     [0, 1, 1]],
    [[1],
     [1],
     [1],
     [1]],
    [[1, 1],
     [1, 1]]
];

/* UI texts */
const TEXT_SCORE = "SCORE";
const TEXT_SCORE_GAMEOVER = "TOTAL SCORE";
const TEXT_LEVEL = "LEVEL";
const TEXT_LINES = "LINES";
const TEXT_NEXT = "NEXT";
const TEXT_GAMEOVER = "GAME OVER";
const TEXT_HOW_TO_PLAY = "HOW TO PLAY";
const TEXT_ARE_SURE = "ARE YOU SURE?";
const TEXT_CREDITS_DEVELOPED = "DEVELOPED BY";
const TEXT_LINK1 = "@Amose Ding";

/* Gameplay settings — assigned from the options object passed to CMain. */
let LEVEL_UP_LINES;
let SCORE_LINE;
let BLOCKS_OCCURENCE;
let NUM_LEVEL_FOR_ADS;
let TIME_REFRESH_GAME;
let MIN_REFRESH_GAME;
let STEP_DECREASE;
let TIME_REFRESH_GAME_KEY_DOWN;

/* ============================ Shared state ============================= */

let s_bMobile = false;
let s_bAudioActive = true;
let s_iAdsLevel = 1;
let s_iOffsetX = 0;
let s_iOffsetY = 0;
let s_iPrevTime = 0;
let s_iTimeElaps = 0;

let s_oCanvas = null;
let s_oStage = null;
let s_oMain = null;
let s_oMenu = null;
let s_oInterface = null;
let s_oGame = null;
let s_oGameField = null;
let s_oSpriteLibrary = null;
let s_oSoundTrack = null;

/* =============================== Helpers =============================== */

function detectMobile() {
    return window.matchMedia("(hover: none) and (pointer: coarse)").matches ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

function createBitmap(oSprite, iWidth, iHeight) {
    const oBmp = new createjs.Bitmap(oSprite);
    const oHitArea = new createjs.Shape();
    if (iWidth && iHeight) {
        oHitArea.graphics.beginFill("#fff").drawRect(0, 0, iWidth, iHeight);
    } else {
        oHitArea.graphics.beginFill("#ff0").drawRect(0, 0, oSprite.width, oSprite.height);
    }
    oBmp.hitArea = oHitArea;
    return oBmp;
}

function createSprite(oSpriteSheet, szState, iRegX, iRegY, iWidth, iHeight) {
    const oSprite = szState !== null ?
        new createjs.Sprite(oSpriteSheet, szState) :
        new createjs.Sprite(oSpriteSheet);
    const oHitArea = new createjs.Shape();
    oHitArea.graphics.beginFill("#000").drawRect(-iRegX, -iRegY, iWidth, iHeight);
    oSprite.hitArea = oHitArea;
    return oSprite;
}

function playSound(szSound, fVolume, iLoop) {
    return createjs.Sound.play(szSound, { loop: iLoop, volume: fVolume });
}

function setVolume(oSoundInstance, fVolume) {
    if (oSoundInstance) {
        oSoundInstance.volume = fVolume;
    }
}

function getParamValue(szParam) {
    return new URLSearchParams(window.location.search).get(szParam);
}

/* One SpriteSheet per source image is enough for every cell that uses it. */
const s_oCellSheetCache = new Map();

function getCellSpriteSheet(oImage) {
    let oSheet = s_oCellSheetCache.get(oImage);
    if (!oSheet) {
        oSheet = new createjs.SpriteSheet({
            images: [oImage],
            frames: {
                width: oImage.width / 2,
                height: oImage.height,
                regX: oImage.width / 4,
                regY: oImage.height / 2
            },
            animations: { normal: [0], complete: [1] }
        });
        s_oCellSheetCache.set(oImage, oSheet);
    }
    return oSheet;
}

/* =========================== CSpriteLibrary ============================ */

class CSpriteLibrary {
    constructor() {
        this._oSprites = {};
        this._iNumSprites = 0;
        this._iLoadedSprites = 0;
        this._cbOnSpriteLoaded = null;
        this._cbOnAllSpritesLoaded = null;
        this._oCbOwner = null;
    }

    init(cbOnSpriteLoaded, cbOnAllSpritesLoaded, oCbOwner) {
        this._oSprites = {};
        this._iNumSprites = 0;
        this._iLoadedSprites = 0;
        this._cbOnSpriteLoaded = cbOnSpriteLoaded;
        this._cbOnAllSpritesLoaded = cbOnAllSpritesLoaded;
        this._oCbOwner = oCbOwner;
    }

    addSprite(szKey, szPath) {
        if (Object.hasOwn(this._oSprites, szKey)) {
            return;
        }
        this._oSprites[szKey] = { szPath, oSprite: new Image() };
        this._iNumSprites++;
    }

    getSprite(szKey) {
        return this._oSprites[szKey] ? this._oSprites[szKey].oSprite : null;
    }

    loadSprites() {
        for (const szKey of Object.keys(this._oSprites)) {
            const oItem = this._oSprites[szKey];
            oItem.oSprite.addEventListener("load", () => this._onSpriteLoaded(), { once: true });
            /* A missing file must not stall the loader forever. */
            oItem.oSprite.addEventListener("error", () => {
                console.error(`CSpriteLibrary: failed to load "${oItem.szPath}"`);
                this._onSpriteLoaded();
            }, { once: true });
            oItem.oSprite.src = oItem.szPath;
        }
    }

    _onSpriteLoaded() {
        this._cbOnSpriteLoaded.call(this._oCbOwner);
        if (++this._iLoadedSprites === this._iNumSprites) {
            this._cbOnAllSpritesLoaded.call(this._oCbOwner);
        }
    }

    getNumSprites() {
        return this._iNumSprites;
    }
}

/* ============================= CPreloader ============================== */

class CPreloader {
    constructor() {
        this._iBarWidth = 0;
        this._iBarHeight = 0;
        this._oContainer = new createjs.Container();
        s_oStage.addChild(this._oContainer);

        s_oSpriteLibrary.init(this._onImagesLoaded, this._onAllImagesLoaded, this);
        s_oSpriteLibrary.addSprite("bg_menu", "./sprites/bg_menu.jpg");
        s_oSpriteLibrary.addSprite("progress_bar", "./sprites/progress_bar.png");
        s_oSpriteLibrary.loadSprites();
    }

    unload() {
        this._oContainer.removeAllChildren();
        s_oStage.removeChild(this._oContainer);
    }

    _onImagesLoaded() {}

    _onAllImagesLoaded() {
        this._attachSprites();
        s_oMain.preloaderReady();
    }

    _attachSprites() {
        const oBg = createBitmap(s_oSpriteLibrary.getSprite("bg_menu"));
        this._oContainer.addChild(oBg);

        const oBarSprite = s_oSpriteLibrary.getSprite("progress_bar");
        this._oProgressBar = createBitmap(oBarSprite);
        this._oProgressBar.x = CANVAS_WIDTH / 2 - oBarSprite.width / 2;
        this._oProgressBar.y = CANVAS_HEIGHT - 240;
        this._oContainer.addChild(this._oProgressBar);

        this._iBarWidth = oBarSprite.width;
        this._iBarHeight = oBarSprite.height;

        this._oMaskPreloader = new createjs.Shape();
        this._oMaskPreloader.graphics.beginFill("rgba(255,255,255,0.01)")
            .drawRect(this._oProgressBar.x, this._oProgressBar.y, 1, this._iBarHeight);
        this._oContainer.addChild(this._oMaskPreloader);
        this._oProgressBar.mask = this._oMaskPreloader;

        this._oTextField = new createjs.Text("", `30px ${PRIMARY_FONT}`, "#fff");
        this._oTextField.x = CANVAS_WIDTH / 2;
        this._oTextField.y = CANVAS_HEIGHT - 250;
        this._oTextField.shadow = new createjs.Shadow("#000", 2, 2, 2);
        this._oTextField.textBaseline = "alphabetic";
        this._oTextField.textAlign = "center";
        this._oContainer.addChild(this._oTextField);
    }

    refreshLoader(iPercent) {
        this._oTextField.text = `${iPercent}%`;
        const iFillWidth = Math.floor(iPercent * this._iBarWidth / 100);
        this._oMaskPreloader.graphics.clear();
        this._oMaskPreloader.graphics.beginFill("rgba(255,255,255,0.01)")
            .drawRect(this._oProgressBar.x, this._oProgressBar.y, iFillWidth, this._iBarHeight);
    }
}

/* ============================= CGfxButton ============================== */

class CGfxButton {
    constructor(iX, iY, oSprite, oParentContainer) {
        this._aCbCompleted = [];
        this._aCbOwner = [];
        this._aParams = [];
        this._fScaleX = 1;
        this._fScaleY = 1;
        this._bBlocked = false;
        this._oParent = oParentContainer || null;

        this._oButton = createBitmap(oSprite);
        this._oButton.x = iX;
        this._oButton.y = iY;
        this._oButton.regX = oSprite.width / 2;
        this._oButton.regY = oSprite.height / 2;
        if (!s_bMobile) {
            this._oButton.cursor = "pointer";
        }
        (this._oParent || s_oStage).addChild(this._oButton);

        this._oButton.on("mousedown", () => this._onButtonDown());
        this._oButton.on("pressup", () => this._onButtonRelease());
    }

    unload() {
        createjs.Tween.removeTweens(this._oButton);
        this._oButton.removeAllEventListeners();
        (this._oParent || s_oStage).removeChild(this._oButton);
    }

    addEventListener(iEvent, cbCompleted, oCbOwner) {
        this._aCbCompleted[iEvent] = cbCompleted;
        this._aCbOwner[iEvent] = oCbOwner;
    }

    addEventListenerWithParams(iEvent, cbCompleted, oCbOwner, aParams) {
        this._aCbCompleted[iEvent] = cbCompleted;
        this._aCbOwner[iEvent] = oCbOwner;
        this._aParams = aParams;
    }

    _onButtonRelease() {
        if (this._bBlocked) {
            return;
        }
        this._oButton.scaleX = this._fScaleX;
        this._oButton.scaleY = this._fScaleY;
        if (this._aCbCompleted[ON_MOUSE_UP]) {
            this._aCbCompleted[ON_MOUSE_UP].call(this._aCbOwner[ON_MOUSE_UP], this._aParams);
        }
    }

    _onButtonDown() {
        if (this._bBlocked) {
            return;
        }
        this._oButton.scaleX = 0.9 * this._fScaleX;
        this._oButton.scaleY = 0.9 * this._fScaleY;
        if (this._aCbCompleted[ON_MOUSE_DOWN]) {
            this._aCbCompleted[ON_MOUSE_DOWN].call(this._aCbOwner[ON_MOUSE_DOWN], this._aParams);
        }
    }

    setVisible(bVisible) { this._oButton.visible = bVisible; }
    setScale(fScale) {
        this._fScaleX = this._fScaleY = fScale;
        this._oButton.scaleX = fScale;
        this._oButton.scaleY = fScale;
    }
    setScaleX(fScale) {
        this._fScaleX = fScale;
        this._oButton.scaleX = fScale;
    }
    setPosition(iX, iY) {
        this._oButton.x = iX;
        this._oButton.y = iY;
    }
    setX(iX) { this._oButton.x = iX; }
    setY(iY) { this._oButton.y = iY; }
    getX() { return this._oButton.x; }
    getY() { return this._oButton.y; }
    getButtonImage() { return this._oButton; }
    block(bBlocked) { this._bBlocked = bBlocked; }
    rotation(iAngle) { this._oButton.rotation = iAngle; }

    pulseAnimation() {
        createjs.Tween.get(this._oButton, { loop: true })
            .to({ scaleX: 0.9 * this._fScaleX, scaleY: 0.9 * this._fScaleY }, 850, createjs.Ease.quadOut)
            .to({ scaleX: this._fScaleX, scaleY: this._fScaleY }, 650, createjs.Ease.quadIn);
    }

    trebleAnimation() {
        createjs.Tween.get(this._oButton, { loop: true })
            .to({ rotation: 5 }, 75, createjs.Ease.quadOut)
            .to({ rotation: -5 }, 140, createjs.Ease.quadIn)
            .to({ rotation: 0 }, 75, createjs.Ease.quadIn)
            .wait(750);
    }
}

/* =============================== CToggle =============================== */

class CToggle {
    constructor(iX, iY, oSprite, bActive) {
        this._aCbCompleted = [];
        this._aCbOwner = [];
        this._aParams = [];
        this._bActive = bActive;

        const oSheet = new createjs.SpriteSheet({
            images: [oSprite],
            frames: {
                width: oSprite.width / 2,
                height: oSprite.height,
                regX: oSprite.width / 4,
                regY: oSprite.height / 2
            },
            animations: { state_true: [0], state_false: [1] }
        });

        this._oToggle = createSprite(oSheet, `state_${this._bActive}`,
            oSprite.width / 4, oSprite.height / 2, oSprite.width / 2, oSprite.height);
        this._oToggle.x = iX;
        this._oToggle.y = iY;
        this._oToggle.stop();
        if (!s_bMobile) {
            this._oToggle.cursor = "pointer";
        }
        s_oStage.addChild(this._oToggle);

        this._oToggle.on("mousedown", () => this._onButtonDown());
        this._oToggle.on("pressup", () => this._onButtonRelease());
    }

    unload() {
        this._oToggle.removeAllEventListeners();
        s_oStage.removeChild(this._oToggle);
    }

    addEventListener(iEvent, cbCompleted, oCbOwner) {
        this._aCbCompleted[iEvent] = cbCompleted;
        this._aCbOwner[iEvent] = oCbOwner;
    }

    setActive(bActive) {
        this._bActive = bActive;
        this._oToggle.gotoAndStop(`state_${this._bActive}`);
    }

    _onButtonRelease() {
        this._oToggle.scaleX = 1;
        this._oToggle.scaleY = 1;
        playSound("click", 1, 0);
        this._bActive = !this._bActive;
        this._oToggle.gotoAndStop(`state_${this._bActive}`);
        if (this._aCbCompleted[ON_MOUSE_UP]) {
            this._aCbCompleted[ON_MOUSE_UP].call(this._aCbOwner[ON_MOUSE_UP], this._aParams);
        }
    }

    _onButtonDown() {
        this._oToggle.scaleX = 0.9;
        this._oToggle.scaleY = 0.9;
        if (this._aCbCompleted[ON_MOUSE_DOWN]) {
            this._aCbCompleted[ON_MOUSE_DOWN].call(this._aCbOwner[ON_MOUSE_DOWN], this._aParams);
        }
    }

    setPosition(iX, iY) {
        this._oToggle.x = iX;
        this._oToggle.y = iY;
    }

    setVisible(bVisible) { this._oToggle.visible = bVisible; }
}

/* ============================= CScoreBoard ============================= */

class CScoreBoard {
    constructor(iX, iY, oSprite, oParentContainer) {
        this._oStartPos = { x: iX, y: iY };
        this._oContainer = new createjs.Container();
        this._oContainer.x = iX;
        this._oContainer.y = iY;
        oParentContainer.addChild(this._oContainer);

        const oBg = createBitmap(oSprite);
        oBg.regX = oSprite.width / 2;
        oBg.regY = oSprite.height / 2;
        this._oContainer.addChild(oBg);

        this._oScoreOutline = new createjs.Text(`${TEXT_SCORE}\n0`, `36px ${PRIMARY_FONT}`, "#025cce");
        this._oScoreOutline.x = 0;
        this._oScoreOutline.y = -26;
        this._oScoreOutline.textAlign = "center";
        this._oScoreOutline.textBaseline = "middle";
        this._oScoreOutline.outline = 4;
        this._oScoreOutline.lineHeight = 50;
        this._oContainer.addChild(this._oScoreOutline);

        this._oScoreText = this._oScoreOutline.clone();
        this._oScoreText.color = "#ffd800";
        this._oScoreText.outline = 0;
        this._oContainer.addChild(this._oScoreText);
    }

    refreshScore(iScore) {
        this._oScoreText.text = `${TEXT_SCORE}\n${iScore}`;
        this._oScoreOutline.text = this._oScoreText.text;
    }

    getStartPos() { return this._oStartPos; }

    setPosition(iX, iY) {
        this._oContainer.x = iX;
        this._oContainer.y = iY;
    }
}

/* ============================= CInfoBoard ============================== */

class CInfoBoard {
    constructor(iX, iY, oSprite, oParentContainer) {
        this._oStartPos = { x: iX, y: iY };
        this._oContainer = new createjs.Container();
        this._oContainer.x = iX;
        this._oContainer.y = iY;
        oParentContainer.addChild(this._oContainer);

        const oBg = createBitmap(oSprite);
        oBg.regX = oSprite.width / 2;
        oBg.regY = oSprite.height / 2;
        this._oContainer.addChild(oBg);

        this._oLevelOutline = new createjs.Text(`${TEXT_LEVEL}\n0`, `33px ${PRIMARY_FONT}`, "#025cce");
        this._oLevelOutline.x = 5;
        this._oLevelOutline.y = -oBg.regY / 2 - 8;
        this._oLevelOutline.textAlign = "center";
        this._oLevelOutline.textBaseline = "middle";
        this._oLevelOutline.outline = 4;
        this._oLevelOutline.lineHeight = 50;
        this._oContainer.addChild(this._oLevelOutline);

        this._oLevelText = this._oLevelOutline.clone();
        this._oLevelText.color = "#ffd800";
        this._oLevelText.outline = 0;
        this._oContainer.addChild(this._oLevelText);

        this._oLinesOutline = new createjs.Text(`${TEXT_LINES}\n0`, `33px ${PRIMARY_FONT}`, "#025cce");
        this._oLinesOutline.x = 5;
        this._oLinesOutline.y = oBg.regY / 2 - 39;
        this._oLinesOutline.textAlign = "center";
        this._oLinesOutline.textBaseline = "middle";
        this._oLinesOutline.outline = 4;
        this._oLinesOutline.lineHeight = 50;
        this._oContainer.addChild(this._oLinesOutline);

        this._oLinesText = this._oLinesOutline.clone();
        this._oLinesText.color = "#ffd800";
        this._oLinesText.outline = 0;
        this._oContainer.addChild(this._oLinesText);
    }

    refreshLevel(iLevel) {
        this._oLevelText.text = `${TEXT_LEVEL}\n${iLevel}`;
        this._oLevelOutline.text = this._oLevelText.text;
    }

    refreshLines(iLines) {
        this._oLinesText.text = `${TEXT_LINES}\n${iLines}`;
        this._oLinesOutline.text = this._oLinesText.text;
    }

    getStartPos() { return this._oStartPos; }

    setPosition(iX, iY) {
        this._oContainer.x = iX;
        this._oContainer.y = iY;
    }
}

/* ================================ CCell ================================ */

class CCell {
    constructor(iX, iY, iRegYOffset, oSpriteImage, oParentContainer) {
        this._oParent = oParentContainer;
        this._iRow = 0;
        this._iCol = 0;

        const oSheet = getCellSpriteSheet(oSpriteImage);
        this._oSprite = createSprite(oSheet, "normal",
            oSpriteImage.width / 4, oSpriteImage.height / 2 + iRegYOffset,
            oSpriteImage.width / 2, oSpriteImage.height);
        this._oSprite.stop();
        this._oSprite.x = iX;
        this._oSprite.y = iY;
        oParentContainer.addChild(this._oSprite);
    }

    setPosition(iX, iY) {
        this._oSprite.x = iX;
        this._oSprite.y = iY;
    }

    getX() { return this._oSprite.x; }
    getY() { return this._oSprite.y; }
    setRow(iRow) { this._iRow = iRow; }
    setCol(iCol) { this._iCol = iCol; }
    getRow() { return this._iRow; }
    getCol() { return this._iCol; }
    changeState(iState) { this._oSprite.gotoAndStop(iState); }
    getSprite() { return this._oSprite; }
    setVisible(bVisible) { this._oSprite.visible = bVisible; }
    getChildIndex() { return this._oParent.getChildIndex(this._oSprite); }
    setChildIndex(iIndex) { this._oParent.setChildIndex(this._oSprite, iIndex); }

    unload() {
        createjs.Tween.removeTweens(this._oSprite);
        this._oParent.removeChild(this._oSprite);
    }
}

/* ============================= CNextBlock ============================== */

class CNextBlock {
    constructor(aBlockMatrix, oSpriteImage, oParentContainer) {
        this._oParent = oParentContainer;
        this._aCells = [];

        let iX = 0;
        let iY = 0;
        for (let i = 0; i < aBlockMatrix.length; i++) {
            for (let j = 0; j < aBlockMatrix[i].length; j++) {
                if (aBlockMatrix[i][j] === 1) {
                    const oCell = new CCell(iX, iY, 0, oSpriteImage, oParentContainer);
                    oCell.setPosition(iX, iY);
                    this._aCells.push(oCell);
                }
                iX += CELL_SIZE + CELL_OFFSET.x;
            }
            iY += CELL_SIZE + CELL_OFFSET.y;
            iX = 0;
        }

        this._iOffsetX = 0.5 * (CELL_SIZE + CELL_OFFSET.x) * aBlockMatrix[0].length;
        this._iOffsetY = 0.5 * (CELL_SIZE + CELL_OFFSET.y) * aBlockMatrix.length;

        this._orderCellsChildIndex();
    }

    _orderCellsChildIndex() {
        let iIndex = this._oParent.numChildren - 1;
        for (let i = 0; i < this._aCells.length; i++) {
            this._aCells[i].setChildIndex(iIndex);
            iIndex--;
        }
    }

    getOffsetX() { return this._iOffsetX; }
    getOffsetY() { return this._iOffsetY; }

    unload() {
        for (let i = 0; i < this._aCells.length; i++) {
            this._aCells[i].unload();
        }
        this._aCells = null;
    }
}

/* =========================== CNextBlockBoard =========================== */

class CNextBlockBoard {
    constructor(iX, iY, oSprite, iBlockType, oParentContainer) {
        this._oStartPos = { x: iX, y: iY };
        this._oContainer = new createjs.Container();
        this._oContainer.x = iX;
        this._oContainer.y = iY;
        oParentContainer.addChild(this._oContainer);

        const oBg = createBitmap(oSprite);
        oBg.regX = oSprite.width / 2;
        oBg.regY = oSprite.height / 2;
        this._oContainer.addChild(oBg);

        const oTitleOutline = new createjs.Text(TEXT_NEXT, `32px ${PRIMARY_FONT}`, "#025cce");
        oTitleOutline.x = 2;
        oTitleOutline.y = -oBg.regY + 53;
        oTitleOutline.textAlign = "center";
        oTitleOutline.textBaseline = "middle";
        oTitleOutline.outline = 5;
        this._oContainer.addChild(oTitleOutline);

        const oTitle = oTitleOutline.clone();
        oTitle.color = "#ffd800";
        oTitle.outline = 0;
        this._oContainer.addChild(oTitle);

        this._oBlockContainer = new createjs.Container();
        this._iBlockAnchorX = 0.15 * oBg.regX;
        this._iBlockAnchorY = 0.25 * oBg.regY + 16;
        this._oContainer.addChild(this._oBlockContainer);

        this._oNextBlock = null;
        this._createNextBlock(iBlockType);
    }

    _createNextBlock(iBlockType) {
        this._oNextBlock = new CNextBlock(BLOCKS_TYPE[iBlockType],
            s_oSpriteLibrary.getSprite(`cell_${iBlockType}`), this._oBlockContainer);
        this._oBlockContainer.x = this._iBlockAnchorX - this._oNextBlock.getOffsetX();
        this._oBlockContainer.y = this._iBlockAnchorY - this._oNextBlock.getOffsetY();
    }

    refreshBlock(iBlockType) {
        this._oNextBlock.unload();
        this._createNextBlock(iBlockType);
    }

    getStartPos() { return this._oStartPos; }

    setPosition(iX, iY) {
        this._oContainer.x = iX;
        this._oContainer.y = iY;
    }
}

/* =============================== CMenu ================================= */

class CMenu {
    constructor() {
        s_oMenu = this;

        this._oBg = createBitmap(s_oSpriteLibrary.getSprite("bg_menu"));
        s_oStage.addChild(this._oBg);

        const oSpriteLogo = s_oSpriteLibrary.getSprite("logo_menu");
        this._oLogo = createBitmap(oSpriteLogo);
        this._oLogo.x = CANVAS_WIDTH_HALF;
        this._oLogo.y = -0.5 * oSpriteLogo.width;
        this._oLogo.regX = 0.5 * oSpriteLogo.width;
        this._oLogo.regY = 0.5 * oSpriteLogo.height;
        this._oLogo.rotation = -15;
        s_oStage.addChild(this._oLogo);

        const oSpriteAudio = s_oSpriteLibrary.getSprite("icon_audio");
        this._oAudioTogglePos = {
            x: CANVAS_WIDTH - oSpriteAudio.width / 2 + 15,
            y: oSpriteAudio.height / 2 + 30
        };
        this._oAudioToggle = new CToggle(this._oAudioTogglePos.x, this._oAudioTogglePos.y,
            oSpriteAudio, s_bAudioActive);
        this._oAudioToggle.addEventListener(ON_MOUSE_UP, this._onAudioToggle, this);

        const oSpritePlay = s_oSpriteLibrary.getSprite("but_play");
        this._oButPlay = new CGfxButton(CANVAS_WIDTH / 2, 1100, oSpritePlay);
        this._oButPlay.addEventListener(ON_MOUSE_UP, this._onButPlayRelease, this);
        this._oButPlay.pulseAnimation();

        const oSpriteInfo = s_oSpriteLibrary.getSprite("but_info");
        this._oButInfoPos = {
            x: oSpriteInfo.width / 2 + 30,
            y: oSpriteInfo.height / 2 + 30
        };
        this._oButInfo = new CGfxButton(this._oButInfoPos.x, this._oButInfoPos.y, oSpriteInfo);
        this._oButInfo.addEventListener(ON_MOUSE_UP, this._onCredits, this);

        const oFade = new createjs.Shape();
        oFade.graphics.beginFill("black").drawRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        s_oStage.addChild(oFade);

        createjs.Tween.get(this._oLogo).wait(300)
            .to({ rotation: 0 }, 1000, createjs.Ease.cubicOut);
        createjs.Tween.get(this._oLogo, { override: false }).wait(300)
            .to({ y: CANVAS_HEIGHT_HALF - 100 }, 1000, createjs.Ease.bounceOut);
        createjs.Tween.get(oFade).to({ alpha: 0 }, 1000).call(() => {
            s_oStage.removeChild(oFade);
        });

        this.refreshButtonPos(s_iOffsetX, s_iOffsetY);
    }

    unload() {
        this._oButPlay.unload();
        this._oButPlay = null;
        this._oButInfo.unload();
        this._oButInfo = null;
        this._oAudioToggle.unload();
        this._oAudioToggle = null;
        createjs.Tween.removeTweens(this._oLogo);
        s_oStage.removeChild(this._oBg);
        this._oBg = null;
        s_oStage.removeAllChildren();
        s_oMenu = null;
    }

    refreshButtonPos(iOffsetX, iOffsetY) {
        this._oAudioToggle.setPosition(this._oAudioTogglePos.x - iOffsetX,
            this._oAudioTogglePos.y + iOffsetY);
        this._oButInfo.setPosition(this._oButInfoPos.x + iOffsetX,
            this._oButInfoPos.y + iOffsetY);
    }

    _onAudioToggle() {
        s_bAudioActive = !s_bAudioActive;
        createjs.Sound.muted = !s_bAudioActive;
    }

    _onCredits() {
        new CCreditsPanel();
        playSound("click", 1, 0);
    }

    _onButPlayRelease() {
        this.unload();
        playSound("click", 1, 0);
        s_oMain.gotoGame();
    }
}

/* =============================== CMain ================================= */

class CMain extends EventTarget {
    constructor(oOptions) {
        super();
        this._oOptions = oOptions;
        this._iState = STATE_LOADING;
        this._bUpdate = false;
        this._iCurResource = 0;
        this._iNumResources = 0;
        this._oPreloader = null;
        this._oGame = null;
        s_oMain = this;
        this._initContainer();
    }

    /* Dispatch a named event; listeners read the payload from evt.detail. */
    trigger(szEvent, oDetail) {
        this.dispatchEvent(new CustomEvent(szEvent, { detail: oDetail }));
    }

    _initContainer() {
        /* CreateJS hit-testing calls getImageData on this internal canvas every
           mouseover tick; recreate it with willReadFrequently to keep the
           readbacks on the CPU path (its own getContext ignores the hint). */
        const oHitCanvas = document.createElement("canvas");
        oHitCanvas.width = oHitCanvas.height = 1;
        const oHitContext = oHitCanvas.getContext("2d", { willReadFrequently: true });
        if (oHitContext) {
            createjs.DisplayObject._hitTestCanvas = oHitCanvas;
            createjs.DisplayObject._hitTestContext = oHitContext;
        }

        s_oCanvas = document.getElementById("canvas");
        s_oStage = new createjs.Stage(s_oCanvas);
        s_oStage.preventSelection = false;
        createjs.Touch.enable(s_oStage);

        s_bMobile = detectMobile();
        if (!s_bMobile) {
            s_oStage.enableMouseOver(20);
            s_oCanvas.addEventListener("contextmenu", (evt) => evt.preventDefault());
        }

        /* Make sure the bitmap font is available before canvas text is drawn. */
        if (document.fonts && document.fonts.load) {
            document.fonts.load(`30px ${PRIMARY_FONT}`).catch(() => {});
        }

        s_iPrevTime = performance.now();
        createjs.Ticker.framerate = FPS;
        createjs.Ticker.on("tick", this._update, this);

        this._initAudioUnlock();

        s_oSpriteLibrary = new CSpriteLibrary();
        this._oPreloader = new CPreloader();
    }

    /* Browsers block audio until the first user gesture: resume the WebAudio
       context (and the soundtrack) on the first interaction. */
    _initAudioUnlock() {
        const fnUnlock = () => {
            const oCtx = createjs.WebAudioPlugin && createjs.WebAudioPlugin.context;
            if (oCtx && oCtx.state !== "running") {
                oCtx.resume().then(() => this._startSoundtrack()).catch(() => {});
            } else {
                this._startSoundtrack();
            }
        };
        document.addEventListener("pointerdown", fnUnlock, { once: true });
        document.addEventListener("keydown", fnUnlock, { once: true });
    }

    _startSoundtrack() {
        if (this._iState === STATE_LOADING || s_oSoundTrack) {
            return;
        }
        /* Playing on a suspended context only triggers Chrome's autoplay
           warning: wait for the first-gesture unlock to resume it instead. */
        const oCtx = createjs.WebAudioPlugin && createjs.WebAudioPlugin.context;
        if (oCtx && oCtx.state !== "running") {
            return;
        }
        s_oSoundTrack = createjs.Sound.play("soundtrack", { loop: -1 });
        if (s_oGame) {
            setVolume(s_oSoundTrack, 0.4);
        }
    }

    preloaderReady() {
        this._initSounds();
        this._loadImages();
        this._bUpdate = true;
    }

    _initSounds() {
        if (!createjs.Sound.initializeDefaultPlugins()) {
            return;
        }
        const aSounds = [
            { szId: "soundtrack", szPath: "./sounds/soundtrack.mp3" },
            { szId: "game_over", szPath: "./sounds/game_over.mp3" },
            { szId: "click", szPath: "./sounds/but_press.mp3" },
            { szId: "delete_lines", szPath: "./sounds/delete_lines.mp3" },
            { szId: "shift_piece", szPath: "./sounds/shift_piece.mp3" }
        ];
        createjs.Sound.on("fileload", this._onResourceLoaded, this);
        for (const oSound of aSounds) {
            createjs.Sound.registerSound(oSound.szPath, oSound.szId);
        }
        this._iNumResources += aSounds.length;
    }

    _loadImages() {
        s_oSpriteLibrary.init(this._onResourceLoaded, this._onAllImagesLoaded, this);

        s_oSpriteLibrary.addSprite("bg_menu", "./sprites/bg_menu.jpg");
        s_oSpriteLibrary.addSprite("bg_game", "./sprites/bg_game.jpg");
        s_oSpriteLibrary.addSprite("but_exit", "./sprites/but_exit.png");
        s_oSpriteLibrary.addSprite("but_pause", "./sprites/but_pause.png");
        s_oSpriteLibrary.addSprite("icon_audio", "./sprites/icon_audio.png");
        s_oSpriteLibrary.addSprite("but_play", "./sprites/but_play.png");
        s_oSpriteLibrary.addSprite("but_restart", "./sprites/but_restart.png");
        s_oSpriteLibrary.addSprite("but_continue", "./sprites/but_continue.png");
        s_oSpriteLibrary.addSprite("but_home", "./sprites/but_home.png");
        s_oSpriteLibrary.addSprite("but_not", "./sprites/but_not.png");
        s_oSpriteLibrary.addSprite("but_rotation", "./sprites/but_rotation.png");
        s_oSpriteLibrary.addSprite("small_logo", "./sprites/small_logo.png");
        s_oSpriteLibrary.addSprite("block_blur", "./sprites/block_blur.png");
        s_oSpriteLibrary.addSprite("block_rotation", "./sprites/block_rotation.png");
        s_oSpriteLibrary.addSprite("block_down", "./sprites/block_down.png");
        s_oSpriteLibrary.addSprite("logo_ctl", "./sprites/logo_ctl.png");
        s_oSpriteLibrary.addSprite("pause_text", "./sprites/pause_text.png");
        s_oSpriteLibrary.addSprite("cell", "./sprites/cell.png");
        s_oSpriteLibrary.addSprite("msg_box", "./sprites/msg_box.png");
        s_oSpriteLibrary.addSprite("but_yes", "./sprites/but_yes.png");
        s_oSpriteLibrary.addSprite("but_info", "./sprites/but_info.png");
        s_oSpriteLibrary.addSprite("arrow", "./sprites/arrow.png");
        s_oSpriteLibrary.addSprite("next_board", "./sprites/next_board.png");
        s_oSpriteLibrary.addSprite("info_board", "./sprites/info_board.png");
        s_oSpriteLibrary.addSprite("score_board", "./sprites/score_board.png");
        s_oSpriteLibrary.addSprite("frame_top", "./sprites/frame_top.png");
        s_oSpriteLibrary.addSprite("frame_bottom", "./sprites/frame_bottom.png");
        s_oSpriteLibrary.addSprite("key_down", "./sprites/key_down.png");
        s_oSpriteLibrary.addSprite("key_up", "./sprites/key_up.png");
        s_oSpriteLibrary.addSprite("key_right", "./sprites/key_right.png");
        s_oSpriteLibrary.addSprite("key_left", "./sprites/key_left.png");
        s_oSpriteLibrary.addSprite("logo_menu", "./sprites/logo_menu.png");
        for (let i = 0; i < BLOCKS_TYPE.length; i++) {
            s_oSpriteLibrary.addSprite(`cell_${i}`, `./sprites/cell_${i}.png`);
        }

        this._iNumResources += s_oSpriteLibrary.getNumSprites();
        s_oSpriteLibrary.loadSprites();
    }

    _onResourceLoaded() {
        this._iCurResource++;
        this._oPreloader.refreshLoader(Math.floor(this._iCurResource / this._iNumResources * 100));
        if (this._iCurResource === this._iNumResources) {
            this._oPreloader.unload();
            this.gotoMenu();
            this._startSoundtrack();
        }
    }

    _onAllImagesLoaded() {}

    gotoMenu() {
        this._iState = STATE_MENU;
        new CMenu();
    }

    gotoGame() {
        this._oGame = new CGame(this._oOptions);
        this._iState = STATE_GAME;
        this.trigger("start_session");
    }

    stopUpdate() {
        this._bUpdate = false;
        createjs.Ticker.paused = true;
        document.getElementById("block_game").hidden = false;
    }

    startUpdate() {
        s_iPrevTime = performance.now();
        this._bUpdate = true;
        createjs.Ticker.paused = false;
        document.getElementById("block_game").hidden = true;
    }

    _update(oEvent) {
        if (!this._bUpdate) {
            return;
        }
        const iCurTime = performance.now();
        s_iTimeElaps = iCurTime - s_iPrevTime;
        s_iPrevTime = iCurTime;

        if (this._iState === STATE_GAME) {
            this._oGame.update();
        }
        s_oStage.update(oEvent);
    }
}

/* ============================= CInterface ============================== */

class CInterface {
    constructor(iNextBlockType) {
        s_oInterface = this;

        const oSpriteExit = s_oSpriteLibrary.getSprite("but_exit");
        this._oExitPos = {
            x: CANVAS_WIDTH - oSpriteExit.width / 2 - 30,
            y: oSpriteExit.height / 2 + 30
        };
        this._oButExit = new CGfxButton(this._oExitPos.x, this._oExitPos.y, oSpriteExit);
        this._oButExit.addEventListener(ON_MOUSE_UP, this._onExit, this);

        const oSpritePause = s_oSpriteLibrary.getSprite("but_pause");
        this._oPausePos = {
            x: CANVAS_WIDTH - oSpritePause.width / 2 - oSpriteExit.width - 45,
            y: oSpritePause.height / 2 + 30
        };
        this._oButPause = new CGfxButton(this._oPausePos.x, this._oPausePos.y, oSpritePause);
        this._oButPause.addEventListener(ON_MOUSE_UP, this.onButPauseRelease, this);

        const oSpriteAudio = s_oSpriteLibrary.getSprite("icon_audio");
        this._oAudioPos = {
            x: CANVAS_WIDTH - oSpriteAudio.width / 2 - oSpritePause.width - oSpriteExit.width / 2 - 60,
            y: oSpriteAudio.height / 2 + 30
        };
        this._oAudioToggle = new CToggle(this._oAudioPos.x, this._oAudioPos.y,
            oSpriteAudio, s_bAudioActive);
        this._oAudioToggle.addEventListener(ON_MOUSE_UP, this._onAudioToggle, this);

        this._oNextBlockBoard = new CNextBlockBoard(800, 417,
            s_oSpriteLibrary.getSprite("next_board"), iNextBlockType, s_oStage);
        this._oInfoBoard = new CInfoBoard(800, 757,
            s_oSpriteLibrary.getSprite("info_board"), s_oStage);
        this._oScoreBoard = new CScoreBoard(800, 1051,
            s_oSpriteLibrary.getSprite("score_board"), s_oStage);

        const oSpriteLogo = s_oSpriteLibrary.getSprite("small_logo");
        this._oLogoPos = {
            x: oSpriteLogo.width / 2 + 30,
            y: oSpriteLogo.height / 2 + 30
        };
        this._oLogo = createBitmap(oSpriteLogo);
        this._oLogo.x = this._oLogoPos.x;
        this._oLogo.y = this._oLogoPos.y;
        this._oLogo.regX = oSpriteLogo.width / 2;
        this._oLogo.regY = oSpriteLogo.height / 2;
        s_oStage.addChild(this._oLogo);

        this._oController = s_bMobile ? new CController() : null;
        this._oPausePanel = null;
        this._oHelpPanel = null;

        this.refreshButtonPos(s_iOffsetX, s_iOffsetY);
    }

    refreshButtonPos(iOffsetX, iOffsetY) {
        this._oAudioToggle.setPosition(this._oAudioPos.x - iOffsetX, this._oAudioPos.y + iOffsetY);
        this._oButPause.setPosition(this._oPausePos.x - iOffsetX, this._oPausePos.y + iOffsetY);
        this._oButExit.setPosition(this._oExitPos.x - iOffsetX, this._oExitPos.y + iOffsetY);

        let oPos = this._oNextBlockBoard.getStartPos();
        this._oNextBlockBoard.setPosition(oPos.x - iOffsetX, oPos.y);
        oPos = this._oInfoBoard.getStartPos();
        this._oInfoBoard.setPosition(oPos.x - iOffsetX, oPos.y);
        oPos = this._oScoreBoard.getStartPos();
        this._oScoreBoard.setPosition(oPos.x - iOffsetX, oPos.y);

        this._oLogo.x = this._oLogoPos.x + iOffsetX;
        this._oLogo.y = this._oLogoPos.y + iOffsetY;

        if (this._oController !== null) {
            oPos = this._oController.getStartPositionControlLeft();
            this._oController.setPositionControlLeft(oPos.x + iOffsetX, oPos.y - iOffsetY);
            oPos = this._oController.getStartPositionControlRight();
            this._oController.setPositionControlRight(oPos.x + iOffsetX, oPos.y - iOffsetY);
            oPos = this._oController.getStartPositionControlUp();
            this._oController.setPositionControlUp(oPos.x - iOffsetX, oPos.y - iOffsetY);
            oPos = this._oController.getStartPositionControlDown();
            this._oController.setPositionControlDown(oPos.x + iOffsetX, oPos.y - iOffsetY);
        }
    }

    refreshScore(iScore) { this._oScoreBoard.refreshScore(iScore); }
    refreshLevel(iLevel) { this._oInfoBoard.refreshLevel(iLevel); }
    refreshLines(iLines) { this._oInfoBoard.refreshLines(iLines); }
    refreshNextBlock(iBlockType) { this._oNextBlockBoard.refreshBlock(iBlockType); }

    onButPauseRelease() {
        playSound("click", 1, 0);
        this._oPausePanel = new CPause();
    }

    unloadPause() {
        this._oPausePanel.unload();
        this._oPausePanel = null;
    }

    showHelpPanel() {
        this._oHelpPanel = new CHelpPanel(0, 0, s_oSpriteLibrary.getSprite("msg_box"));
    }

    unloadHelp() {
        this._oHelpPanel = null;
    }

    gameOver(iScore, iLevel, iLines) {
        new CGameOver(s_oSpriteLibrary.getSprite("msg_box"), iScore, iLevel, iLines);
    }

    _onButMenuRelease() {
        playSound("click", 1, 0);
        s_oGame.onExit();
    }

    _onButRestartLevelRelease() {
        s_oGame.restartGame();
        s_oMain.trigger("restart_level", 1);
    }

    _onExit() {
        new CAreYouSurePanel(s_oStage).show();
        playSound("click", 1, 0);
    }

    _onAudioToggle() {
        s_bAudioActive = !s_bAudioActive;
        createjs.Sound.muted = !s_bAudioActive;
    }

    unload() {
        this._oButExit.unload();
        this._oButExit = null;
        this._oButPause.unload();
        this._oButPause = null;
        this._oAudioToggle.unload();
        this._oAudioToggle = null;
        if (this._oController !== null) {
            this._oController.unload();
            this._oController = null;
        }
        s_oInterface = null;
    }
}

/* ============================= CHelpPanel ============================== */

class CHelpPanel {
    constructor(iX, iY, oSpriteBox) {
        this._bExited = false;

        this._oContainer = new createjs.Container();
        this._oContainer.x = iX;
        this._oContainer.y = iY;
        s_oStage.addChild(this._oContainer);

        const oFade = new createjs.Shape();
        oFade.graphics.beginFill("black").drawRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        oFade.alpha = 0.7;
        this._oContainer.addChild(oFade);

        const oBox = createBitmap(oSpriteBox);
        oBox.x = CANVAS_WIDTH_HALF;
        oBox.y = CANVAS_HEIGHT_HALF;
        oBox.regX = 0.5 * oSpriteBox.width;
        oBox.regY = 0.5 * oSpriteBox.height;
        this._oContainer.addChild(oBox);

        const oTitleOutline = new createjs.Text(TEXT_HOW_TO_PLAY, `50px ${PRIMARY_FONT}`, "#0025c2");
        oTitleOutline.textAlign = "center";
        oTitleOutline.lineWidth = 500;
        oTitleOutline.x = CANVAS_WIDTH_HALF;
        oTitleOutline.y = CANVAS_HEIGHT_HALF - 210;
        oTitleOutline.outline = 4;
        this._oContainer.addChild(oTitleOutline);

        const oTitle = oTitleOutline.clone();
        oTitle.color = "#ffd800";
        oTitle.outline = 0;
        this._oContainer.addChild(oTitle);

        let oSpriteLeft, oSpriteUp, oSpriteRight, oSpriteDown;
        if (s_bMobile) {
            oSpriteLeft = s_oSpriteLibrary.getSprite("arrow");
            oSpriteUp = s_oSpriteLibrary.getSprite("arrow");
            oSpriteRight = s_oSpriteLibrary.getSprite("arrow");
            oSpriteDown = s_oSpriteLibrary.getSprite("but_rotation");
        } else {
            oSpriteLeft = s_oSpriteLibrary.getSprite("key_left");
            oSpriteUp = s_oSpriteLibrary.getSprite("key_up");
            oSpriteRight = s_oSpriteLibrary.getSprite("key_right");
            oSpriteDown = s_oSpriteLibrary.getSprite("key_down");
        }

        const oKeysContainer = new createjs.Container();
        const oBlockBlur = this._createKey(CANVAS_WIDTH_HALF, CANVAS_HEIGHT_HALF - 100,
            s_oSpriteLibrary.getSprite("block_blur"));
        const oBlockDown = this._createKey(CANVAS_WIDTH_HALF - 125, CANVAS_HEIGHT_HALF + 30,
            s_oSpriteLibrary.getSprite("block_down"));
        const oBlockRot = this._createKey(CANVAS_WIDTH_HALF + 125, CANVAS_HEIGHT_HALF + 30,
            s_oSpriteLibrary.getSprite("block_rotation"));
        const oKeyLeft = this._createKey(CANVAS_WIDTH_HALF - 135, CANVAS_HEIGHT_HALF - 90, oSpriteLeft);
        const oKeyUp = this._createKey(CANVAS_WIDTH_HALF + 125, CANVAS_HEIGHT_HALF + 170, oSpriteUp);
        const oKeyRight = this._createKey(CANVAS_WIDTH_HALF + 135, CANVAS_HEIGHT_HALF - 90, oSpriteRight);
        const oKeyDown = this._createKey(CANVAS_WIDTH_HALF - 125, CANVAS_HEIGHT_HALF + 170, oSpriteDown);
        if (s_bMobile) {
            oKeyLeft.scaleX = -1;
            oKeyUp.rotation = 270;
        }
        oKeysContainer.addChild(oKeyLeft, oKeyUp, oKeyRight, oKeyDown, oBlockBlur, oBlockDown, oBlockRot);
        this._oContainer.addChild(oKeysContainer);

        if (!s_bMobile) {
            this._oContainer.cursor = "pointer";
        }
        this._fnPressUp = () => this._onExitHelp();
        this._oContainer.on("pressup", this._fnPressUp);
    }

    _createKey(iX, iY, oSprite) {
        const oBmp = createBitmap(oSprite);
        oBmp.x = iX;
        oBmp.y = iY;
        oBmp.regX = 0.5 * oSprite.width;
        oBmp.regY = 0.5 * oSprite.height;
        return oBmp;
    }

    unload() {
        this._oContainer.off("pressup", this._fnPressUp);
        createjs.Tween.get(this._oContainer)
            .to({ alpha: 0 }, 500, createjs.Ease.cubicIn)
            .call(() => s_oStage.removeChild(this._oContainer));
    }

    _onExitHelp() {
        if (this._bExited) {
            return;
        }
        this._bExited = true;
        this.unload();
        s_oGame._onExitHelpPanel();
    }
}

/* ============================== CGameOver ============================== */

class CGameOver {
    constructor(oSpriteBox, iScore, iLevel, iLines) {
        s_oGame.setPause(true);

        this._oContainer = new createjs.Container();
        this._oPanelContainer = new createjs.Container();
        this._oPanelContainer.y = -CANVAS_WIDTH_HALF - 0.5 * oSpriteBox.width;

        const oBox = createBitmap(oSpriteBox);
        oBox.x = CANVAS_WIDTH_HALF;
        oBox.y = CANVAS_HEIGHT_HALF;
        oBox.regX = 0.5 * oSpriteBox.width;
        oBox.regY = 0.5 * oSpriteBox.height;
        this._oPanelContainer.addChild(oBox);

        this._oFade = new createjs.Shape();
        this._oFade.graphics.beginFill("black").drawRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        this._oFade.alpha = 0;
        /* Block clicks on everything behind the panel. */
        this._oFade.on("click", () => {});
        this._oContainer.addChild(this._oFade);

        const iCenterX = CANVAS_WIDTH_HALF;
        const iCenterY = CANVAS_HEIGHT_HALF - 75;

        const oTitleOutline = new createjs.Text(TEXT_GAMEOVER, `60px ${PRIMARY_FONT}`, "#025cce");
        oTitleOutline.textAlign = "center";
        oTitleOutline.textBaseline = "alphabetic";
        oTitleOutline.x = iCenterX;
        oTitleOutline.y = iCenterY - 50;
        oTitleOutline.outline = OUTLINE_TEXT;
        this._oPanelContainer.addChild(oTitleOutline);

        const oTitle = oTitleOutline.clone();
        oTitle.color = "#ffd800";
        oTitle.outline = 0;
        this._oPanelContainer.addChild(oTitle);

        const oLevelOutline = new createjs.Text(`${TEXT_LEVEL}\n${iLevel}`, `40px ${PRIMARY_FONT}`, "#025cce");
        oLevelOutline.textAlign = "center";
        oLevelOutline.textBaseline = "alphabetic";
        oLevelOutline.x = iCenterX - 150;
        oLevelOutline.y = iCenterY + 25;
        oLevelOutline.lineHeight = 50;
        oLevelOutline.outline = OUTLINE_TEXT;
        this._oPanelContainer.addChild(oLevelOutline);

        const oLevel = oLevelOutline.clone();
        oLevel.color = "#ffd800";
        oLevel.outline = 0;
        this._oPanelContainer.addChild(oLevel);

        const oLinesOutline = new createjs.Text(`${TEXT_LINES}\n${iLines}`, `40px ${PRIMARY_FONT}`, "#025cce");
        oLinesOutline.textAlign = "center";
        oLinesOutline.textBaseline = "alphabetic";
        oLinesOutline.x = iCenterX + 150;
        oLinesOutline.y = iCenterY + 25;
        oLinesOutline.lineHeight = 50;
        oLinesOutline.outline = OUTLINE_TEXT;
        this._oPanelContainer.addChild(oLinesOutline);

        const oLines = oLinesOutline.clone();
        oLines.color = "#ffd800";
        oLines.outline = 0;
        this._oPanelContainer.addChild(oLines);

        const oScoreOutline = new createjs.Text(`${TEXT_SCORE_GAMEOVER}\n\n${iScore}`,
            `40px ${PRIMARY_FONT}`, "#025cce");
        oScoreOutline.textAlign = "center";
        oScoreOutline.textBaseline = "alphabetic";
        oScoreOutline.x = iCenterX;
        oScoreOutline.y = iCenterY + 150;
        oScoreOutline.outline = 4;
        this._oPanelContainer.addChild(oScoreOutline);

        const oScore = oScoreOutline.clone();
        oScore.color = "#ffd800";
        oScore.outline = 0;
        this._oPanelContainer.addChild(oScore);

        this._oContainer.addChild(this._oPanelContainer);
        s_oStage.addChild(this._oContainer);

        this._oButHome = new CGfxButton(CANVAS_WIDTH_HALF - 250, CANVAS_HEIGHT_HALF + 150,
            s_oSpriteLibrary.getSprite("but_home"), this._oPanelContainer);
        this._oButHome.addEventListener(ON_MOUSE_UP, this._onMenu, this);

        this._oButRestart = new CGfxButton(CANVAS_WIDTH_HALF + 250, CANVAS_HEIGHT_HALF + 150,
            s_oSpriteLibrary.getSprite("but_restart"), this._oPanelContainer);
        this._oButRestart.addEventListener(ON_MOUSE_UP, this._onRestart, this);
        this._oButRestart.pulseAnimation();

        createjs.Tween.get(this._oFade).to({ alpha: 0.5 }, 750, createjs.Ease.cubicOut);
        createjs.Tween.get(this._oPanelContainer)
            .to({ y: 0 }, 1500, createjs.Ease.bounceOut)
            .call(() => {
                if (s_iAdsLevel === NUM_LEVEL_FOR_ADS) {
                    s_oMain.trigger("show_interlevel_ad");
                    s_iAdsLevel = 1;
                } else {
                    s_iAdsLevel++;
                }
            });

        s_oMain.trigger("save_score", iScore);
        s_oMain.trigger("share_event", iScore);
    }

    unload() {
        this._oFade.removeAllEventListeners();
        this._oButHome.unload();
        this._oButHome = null;
        this._oButRestart.unload();
        this._oButRestart = null;
        s_oStage.removeChild(this._oContainer);
    }

    _onMenu() {
        this.unload();
        s_oInterface._onButMenuRelease();
    }

    _onRestart() {
        this.unload();
        s_oInterface._onButRestartLevelRelease();
    }
}

/* =============================== CPause ================================ */

class CPause {
    constructor() {
        this._oContainer = new createjs.Container();
        this._oContainer.alpha = 0;

        this._oBg = createBitmap(s_oSpriteLibrary.getSprite("bg_game"));
        /* Swallow clicks on the underlying game. */
        this._oBg.on("click", () => {});
        this._oContainer.addChild(this._oBg);

        const oSpriteText = s_oSpriteLibrary.getSprite("pause_text");
        const oPauseText = createBitmap(oSpriteText);
        oPauseText.x = CANVAS_WIDTH_HALF;
        oPauseText.y = CANVAS_HEIGHT_HALF - 200;
        oPauseText.regX = 0.5 * oSpriteText.width;
        oPauseText.regY = 0.5 * oSpriteText.height;
        this._oContainer.addChild(oPauseText);

        this._oButContinue = new CGfxButton(CANVAS_WIDTH_HALF, CANVAS_HEIGHT_HALF + 100,
            s_oSpriteLibrary.getSprite("but_continue"), this._oContainer);
        this._oButContinue.addEventListener(ON_MOUSE_UP, this._onLeavePause, this);

        s_oStage.addChild(this._oContainer);
        this._onPause(true);

        createjs.Tween.get(this._oContainer)
            .to({ alpha: 1 }, 300, createjs.Ease.quartOut)
            .call(() => {
                createjs.Ticker.paused = true;
            });
    }

    _onPause(bPause) {
        s_oGame.setPause(bPause);
    }

    unload() {
        this._oBg.removeAllEventListeners();
        this._oButContinue.unload();
        this._oButContinue = null;
        s_oStage.removeChild(this._oContainer);
    }

    _onLeavePause() {
        playSound("click", 1, 0);
        createjs.Ticker.paused = false;
        createjs.Tween.removeTweens(this._oContainer);
        createjs.Tween.get(this._oContainer)
            .to({ alpha: 0 }, 300, createjs.Ease.quartIn)
            .call(() => {
                this._onPause(false);
                s_oInterface.unloadPause();
            });
    }
}

/* ============================ CCreditsPanel ============================ */

class CCreditsPanel {
    constructor() {
        this._oContainer = new createjs.Container();
        this._oContainer.y = -130;
        s_oStage.addChild(this._oContainer);

        const oFade = new createjs.Shape();
        oFade.graphics.beginFill("black").drawRect(0, 130, CANVAS_WIDTH, CANVAS_HEIGHT);
        oFade.alpha = 0.7;
        this._oContainer.addChild(oFade);

        const oSpriteBox = s_oSpriteLibrary.getSprite("msg_box");
        const oBox = createBitmap(oSpriteBox);
        oBox.x = CANVAS_WIDTH_HALF;
        oBox.y = CANVAS_HEIGHT_HALF + 130;
        oBox.regX = 0.5 * oSpriteBox.width;
        oBox.regY = 0.5 * oSpriteBox.height;
        this._oContainer.addChild(oBox);

        this._oHitArea = new createjs.Shape();
        this._oHitArea.graphics.beginFill("#0f0f0f").drawRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        this._oHitArea.alpha = 0.01;
        this._oContainer.addChild(this._oHitArea);

        this._oButExit = new CGfxButton(800, 640, s_oSpriteLibrary.getSprite("but_exit"), this._oContainer);
        this._oButExit.addEventListener(ON_MOUSE_UP, this.unload, this);

        const oTextOutline = new createjs.Text(TEXT_CREDITS_DEVELOPED, `40px ${PRIMARY_FONT}`, "#025cce");
        oTextOutline.textAlign = "center";
        oTextOutline.textBaseline = "alphabetic";
        oTextOutline.x = CANVAS_WIDTH_HALF;
        oTextOutline.y = 770;
        oTextOutline.outline = OUTLINE_TEXT;
        this._oContainer.addChild(oTextOutline);

        const oText = oTextOutline.clone();
        oText.color = "#ffd800";
        oText.outline = 0;
        this._oContainer.addChild(oText);

        const oSpriteLogo = s_oSpriteLibrary.getSprite("logo_ctl");
        const oLogo = createBitmap(oSpriteLogo);
        oLogo.regX = oSpriteLogo.width / 2;
        oLogo.regY = oSpriteLogo.height / 2;
        oLogo.x = CANVAS_WIDTH_HALF;
        oLogo.y = 850;
        this._oContainer.addChild(oLogo);

        const oLinkOutline = new createjs.Text(TEXT_LINK1, `40px ${PRIMARY_FONT}`, "#025cce");
        oLinkOutline.textAlign = "center";
        oLinkOutline.textBaseline = "alphabetic";
        oLinkOutline.x = CANVAS_WIDTH_HALF;
        oLinkOutline.y = 980;
        oLinkOutline.outline = OUTLINE_TEXT;
        this._oContainer.addChild(oLinkOutline);

        const oLink = oLinkOutline.clone();
        oLink.color = "#ffd800";
        oLink.outline = 0;
        this._oContainer.addChild(oLink);
    }

    unload() {
        playSound("click", 1, 0);
        this._oHitArea.removeAllEventListeners();
        this._oButExit.unload();
        this._oButExit = null;
        s_oStage.removeChild(this._oContainer);
    }
}

/* =========================== CAreYouSurePanel ========================== */

class CAreYouSurePanel {
    constructor(oParentContainer) {
        this._oParent = oParentContainer;
        this._oContainer = new createjs.Container();
        this._oContainer.visible = false;
        this._oParent.addChild(this._oContainer);

        const oFade = new createjs.Shape();
        oFade.graphics.beginFill("black").drawRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        oFade.alpha = 0.7;
        oFade.on("click", () => {});
        this._oContainer.addChild(oFade);

        const oSpriteBox = s_oSpriteLibrary.getSprite("msg_box");
        const oBox = createBitmap(oSpriteBox);
        oBox.x = CANVAS_WIDTH_HALF;
        oBox.y = CANVAS_HEIGHT_HALF;
        oBox.regX = 0.5 * oSpriteBox.width;
        oBox.regY = 0.5 * oSpriteBox.height;
        oBox.on("click", () => {});
        this._oContainer.addChild(oBox);

        const oTextOutline = new createjs.Text(TEXT_ARE_SURE, `60px ${PRIMARY_FONT}`, "#0025c2");
        oTextOutline.x = CANVAS_WIDTH_HALF;
        oTextOutline.y = CANVAS_HEIGHT_HALF - 100;
        oTextOutline.textAlign = "center";
        oTextOutline.textBaseline = "middle";
        oTextOutline.outline = 5;
        this._oContainer.addChild(oTextOutline);

        const oText = oTextOutline.clone();
        oText.color = "#ffd800";
        oText.outline = 0;
        this._oContainer.addChild(oText);

        this._oButYes = new CGfxButton(CANVAS_WIDTH_HALF + 170, oTextOutline.y + 200,
            s_oSpriteLibrary.getSprite("but_yes"), this._oContainer);
        this._oButYes.addEventListener(ON_MOUSE_UP, this._onButYes, this);

        this._oButNo = new CGfxButton(CANVAS_WIDTH_HALF - 170, oTextOutline.y + 200,
            s_oSpriteLibrary.getSprite("but_not"), this._oContainer);
        this._oButNo.addEventListener(ON_MOUSE_UP, this._onButNo, this);
    }

    _onPause(bPause) {
        s_oGame.setPause(bPause);
        createjs.Ticker.paused = bPause;
    }

    show() {
        this._onPause(true);
        this._oContainer.visible = true;
    }

    unload() {
        this._oButNo.unload();
        this._oButYes.unload();
        this._oParent.removeChild(this._oContainer);
    }

    _onButYes() {
        this.unload();
        this._onPause(false);
        playSound("click", 1, 0);
        s_oGame.onExit();
    }

    _onButNo() {
        this.unload();
        this._onPause(false);
        playSound("click", 1, 0);
    }
}

/* ============================= CController ============================= */
/* On-screen touch controls, mobile only. */

class CController {
    constructor() {
        this._oPosRight = { x: CANVAS_WIDTH_HALF - 210, y: CANVAS_HEIGHT - 80 };
        this._oPosLeft = { x: CANVAS_WIDTH_HALF - 380, y: CANVAS_HEIGHT - 80 };
        this._oPosUp = { x: CANVAS_WIDTH_HALF + 380, y: CANVAS_HEIGHT - 80 };
        this._oPosDown = { x: CANVAS_WIDTH_HALF - 60, y: CANVAS_HEIGHT - 80 };

        const oSpriteArrow = s_oSpriteLibrary.getSprite("arrow");
        const oSpriteRotation = s_oSpriteLibrary.getSprite("but_rotation");

        this._oButLeft = new CGfxButton(this._oPosLeft.x, this._oPosLeft.y, oSpriteArrow, s_oStage);
        this._oButLeft.addEventListener(ON_MOUSE_DOWN, s_oGame.onLeft, s_oGame);
        this._oButLeft.addEventListener(ON_MOUSE_UP, s_oGame.dirKeyUp, s_oGame);
        this._oButLeft.setScaleX(-1);

        this._oButRight = new CGfxButton(this._oPosRight.x, this._oPosRight.y, oSpriteArrow, s_oStage);
        this._oButRight.addEventListener(ON_MOUSE_DOWN, s_oGame.onRight, s_oGame);
        this._oButRight.addEventListener(ON_MOUSE_UP, s_oGame.dirKeyUp, s_oGame);

        this._oButUp = new CGfxButton(this._oPosUp.x, this._oPosUp.y, oSpriteRotation, s_oStage);
        this._oButUp.addEventListener(ON_MOUSE_DOWN, s_oGame.onUp, s_oGame);

        this._oButDown = new CGfxButton(this._oPosDown.x, this._oPosDown.y, oSpriteArrow, s_oStage);
        this._oButDown.addEventListener(ON_MOUSE_DOWN, s_oGame.onDown, s_oGame);
        this._oButDown.addEventListener(ON_MOUSE_UP, s_oGame.onDownKeyUp, s_oGame);
        this._oButDown.rotation(90);
    }

    getStartPositionControlRight() { return this._oPosRight; }
    getStartPositionControlLeft() { return this._oPosLeft; }
    getStartPositionControlUp() { return this._oPosUp; }
    getStartPositionControlDown() { return this._oPosDown; }

    setPositionControlRight(iX, iY) { this._oButRight.setPosition(iX, iY); }
    setPositionControlLeft(iX, iY) { this._oButLeft.setPosition(iX, iY); }
    setPositionControlUp(iX, iY) { this._oButUp.setPosition(iX, iY); }
    setPositionControlDown(iX, iY) { this._oButDown.setPosition(iX, iY); }

    unload() {
        this._oButLeft.unload();
        this._oButLeft = null;
        this._oButRight.unload();
        this._oButRight = null;
        this._oButUp.unload();
        this._oButUp = null;
        this._oButDown.unload();
        this._oButDown = null;
    }
}

/* =============================== CEdges ================================ */

class CEdges {
    constructor() {
        const oSpriteBottom = s_oSpriteLibrary.getSprite("frame_bottom");
        this._oFrameBottom = createBitmap(oSpriteBottom);
        this._oFrameBottom.x = 300 + 0.5 * oSpriteBottom.width;
        this._oFrameBottom.y = 713;
        this._oFrameBottom.regX = oSpriteBottom.width;
        this._oFrameBottom.regY = 0.5 * oSpriteBottom.height;
        s_oStage.addChild(this._oFrameBottom);
    }

    createIEdge() {
        const oSpriteTop = s_oSpriteLibrary.getSprite("frame_top");
        this._oFrameTop = createBitmap(oSpriteTop);
        this._oFrameTop.x = 88;
        this._oFrameTop.y = 709;
        this._oFrameTop.regX = 0.5 * oSpriteTop.width;
        this._oFrameTop.regY = 0.5 * oSpriteTop.height;
        s_oStage.addChild(this._oFrameTop);
    }
}

/* =============================== CBlock ================================ */

class CBlock {
    constructor(iType, oSpriteImage, oParentContainer) {
        this._iOrientation = 0;
        this._bReplace = false;
        this._oParentContainer = oParentContainer;
        this._oSpriteImage = oSpriteImage;
        this._aBlockMatrix = BLOCKS_TYPE[iType].map((aRow) => aRow.slice());
        this._iCol = Math.floor(GRID_X_HALF - this.getWidth() / 2);
        this._iRow = 0;
        this._aCells = this._createSpriteBlock();
        this.refreshCellPosition();
        this._orderCellsChildIndex();
    }

    getHeight() { return this._aBlockMatrix.length; }
    getWidth() { return this._aBlockMatrix[0].length; }

    _createSpriteBlock() {
        const aCells = [];
        for (let i = 0; i < this._aBlockMatrix.length; i++) {
            for (let j = 0; j < this._aBlockMatrix[i].length; j++) {
                if (this._aBlockMatrix[i][j] === 1) {
                    const iRow = this._iRow + i;
                    const iCol = this._iCol + j;
                    const oCell = new CCell(s_oGameField.getXByCol(iCol), s_oGameField.getYByRow(iRow),
                        0, this._oSpriteImage, this._oParentContainer);
                    oCell.setRow(iRow);
                    oCell.setCol(iCol);
                    aCells.push(oCell);
                }
            }
        }
        return aCells;
    }

    _orderCellsChildIndex() {
        let iIndex = this._oParentContainer.numChildren - 1;
        for (let i = 0; i < this._aCells.length; i++) {
            this._aCells[i].setChildIndex(iIndex);
            iIndex--;
        }
    }

    /* Walks the block matrix cell by cell; used by CGameField.checkDirection. */
    updateRenderOffsets(oOffset) {
        oOffset.x++;
        if (oOffset.x >= this.getWidth()) {
            oOffset.y++;
            oOffset.x = 0;
        }
        return oOffset;
    }

    pieceFilled(iStep) {
        const oCoords = this.stepToCoordinates(iStep);
        return !!this._aBlockMatrix[oCoords.y][oCoords.x];
    }

    stepToCoordinates(iStep) {
        return {
            x: iStep % this.getWidth(),
            y: Math.floor(iStep / this.getWidth())
        };
    }

    down() {
        s_oGameField.checkHitBottom(this);
        if (this._bReplace !== true) {
            this._iRow += 1;
            this.refreshCellPosition();
        }
    }

    refreshCellPosition() {
        let iCellIdx = 0;
        for (let i = 0; i < this._aBlockMatrix.length; i++) {
            const iRow = this._iRow + i;
            if (iRow > GRID_Y - 1) {
                break;
            }
            for (let j = 0; j < this._aBlockMatrix[i].length; j++) {
                if (this._aBlockMatrix[i][j] === 1) {
                    const iCol = Math.min(this._iCol + j, GRID_X - 1);
                    const oCell = this._aCells[iCellIdx];
                    oCell.setPosition(s_oGameField.getXByCol(iCol), s_oGameField.getYByRow(iRow));
                    oCell.setRow(iRow);
                    oCell.setCol(iCol);
                    oCell.setChildIndex(s_oGameField.getChildID(iRow, iCol));
                    iCellIdx++;
                }
            }
        }
    }

    setReplace(bReplace) { this._bReplace = bReplace; }
    getReplace() { return this._bReplace; }
    getCol() { return this._iCol; }
    getRow() { return this._iRow; }
    setCol(iCol) { this._iCol = iCol; }
    setRow(iRow) { this._iRow = iRow; }
    getBlock() { return this._aCells; }

    _rotateBlock(aMatrix) {
        const aRotated = [];
        for (let iCol = aMatrix[0].length - 1; iCol > -1; iCol--) {
            const aRow = [];
            for (let i = 0; i < aMatrix.length; i++) {
                aRow.push(aMatrix[i][iCol]);
            }
            aRotated.push(aRow);
        }
        return aRotated;
    }

    getOrientation() { return this._iOrientation; }

    setOrientation(iAngle) {
        if (iAngle === 360) {
            iAngle = 0;
        }
        /* badRotation() may kick the block away from the right wall (result 2);
           retry once from the new column instead of recursing unbounded. */
        for (let iAttempt = 0; iAttempt < 2; iAttempt++) {
            const aRotated = this._rotateBlock(this._aBlockMatrix);
            const iResult = s_oGameField.badRotation(aRotated, this);
            if (iResult === 0) {
                this._iOrientation = iAngle;
                this._aBlockMatrix = aRotated;
                return;
            }
            if (iResult !== 2) {
                return;
            }
        }
    }

    unload() {
        for (let i = 0; i < this._aCells.length; i++) {
            this._aCells[i].unload();
        }
        this._aCells = null;
    }
}

/* ============================= CGameField ============================== */

class CGameField {
    constructor() {
        s_oGameField = this;
        this._bAnimFullLines = false;
        this._aBoard = [];

        let iX = START_GRID_X;
        let iY = START_GRID_Y;
        for (let iRow = 0; iRow < GRID_Y; iRow++) {
            this._aBoard[iRow] = [];
            for (let iCol = 0; iCol < GRID_X; iCol++) {
                this._aBoard[iRow][iCol] = {
                    x: iX,
                    y: iY,
                    occupied: false,
                    cell: null,
                    childID: null
                };
                this._createCellTest(iX, iY);
                iX += CELL_SIZE + CELL_OFFSET.x;
            }
            iY += CELL_SIZE + CELL_OFFSET.y;
            iX = START_GRID_X;
        }
        this._setID();
    }

    /* Debug helper: draws the grid cells when SHOW_CELL is enabled. */
    _createCellTest(iX, iY) {
        if (!SHOW_CELL) {
            return;
        }
        const oSprite = s_oSpriteLibrary.getSprite("cell");
        const oBmp = createBitmap(oSprite);
        oBmp.x = iX;
        oBmp.y = iY;
        oBmp.regX = 0.5 * oSprite.width;
        oBmp.regY = 0.5 * oSprite.height;
        s_oStage.addChild(oBmp);
        s_oStage.setChildIndex(oBmp, 1);
    }

    /* Creates one invisible placeholder cell per grid slot so falling blocks
       can be z-ordered by grid position (see getChildID). */
    _setID() {
        const oSprite = s_oSpriteLibrary.getSprite("cell_0");
        for (let iRow = GRID_Y - 1; iRow > -1; iRow--) {
            for (let iCol = GRID_X - 1; iCol > -1; iCol--) {
                this._aBoard[iRow][iCol].childID = new CCell(this._aBoard[iRow][iCol].x,
                    this._aBoard[iRow][iCol].y, 0, oSprite, s_oGame.getContainerGame());
                this._aBoard[iRow][iCol].childID.setVisible(false);
            }
        }
    }

    getXByCol(iCol) { return this._aBoard[0][iCol].x; }
    getYByRow(iRow) { return this._aBoard[iRow][0].y; }
    getChildID(iRow, iCol) { return this._aBoard[iRow][iCol].childID.getChildIndex(); }
    isAnimFullLines() { return this._bAnimFullLines; }

    /* Returns true when the block cannot move one step in the given direction.
       Called without a direction it checks the block's spawn position. */
    checkDirection(oBlock, iDirection) {
        let oOffset = { x: 0, y: 0 };
        for (let i = 0; i < oBlock.getWidth() * oBlock.getHeight(); i++) {
            let iCol = oBlock.getCol() + oOffset.x;
            let iRow = oBlock.getRow() + oOffset.y;
            switch (iDirection) {
                case UP: iRow--; break;
                case RIGHT: iCol++; break;
                case DOWN: iRow++; break;
                case LEFT: iCol--; break;
            }
            if (iRow > GRID_Y - 1) {
                return true;
            }
            if (iCol < 0 || iCol > GRID_X - 1) {
                return true;
            }
            if (iRow >= 0 && this._aBoard[iRow][iCol].occupied && oBlock.pieceFilled(i)) {
                return true;
            }
            oOffset = oBlock.updateRenderOffsets(oOffset);
        }
        return false;
    }

    checkHitBottom(oBlock) {
        let bHit = this.checkDirection(oBlock, DOWN);
        if (oBlock.getRow() + oBlock.getHeight() >= GRID_Y) {
            bHit = true;
        }
        if (!bHit) {
            return;
        }
        oBlock.setReplace(true);
        const aCells = oBlock.getBlock();
        for (let i = 0; i < aCells.length; i++) {
            const oSlot = this._aBoard[aCells[i].getRow()][aCells[i].getCol()];
            oSlot.occupied = true;
            oSlot.cell = aCells[i];
        }
        this.checkForFullLines();
    }

    /* Validates a rotated matrix at the block's position.
       0 = rotation is fine, 1 = blocked, 2 = kicked away from the right wall
       (the block column was adjusted — the caller should retry). */
    badRotation(aRotatedBlock, oBlock) {
        let iOffsetX = 0;
        let iOffsetY = 0;
        for (let i = 0; i < aRotatedBlock[0].length * aRotatedBlock.length; i++) {
            const iCol = oBlock.getCol() + iOffsetX;
            const iRow = oBlock.getRow() + iOffsetY;
            if (iRow > GRID_Y - 1) {
                return 1;
            }
            if (iCol > GRID_X - 1) {
                oBlock.setCol(GRID_X - aRotatedBlock[0].length);
                return 2;
            }
            if (this._aBoard[iRow][iCol].occupied) {
                return 1;
            }
            iOffsetX++;
            if (iOffsetX >= aRotatedBlock[0].length) {
                iOffsetY++;
                iOffsetX = 0;
            }
        }
        return 0;
    }

    checkForFullLines() {
        let iLines = 0;
        const aFullRows = [];
        let iTotalDelay = 0;

        for (let iRow = 0; iRow < GRID_Y; iRow++) {
            let iOccupied = 0;
            for (let iCol = 0; iCol < GRID_X; iCol++) {
                if (this._aBoard[iRow][iCol].occupied) {
                    iOccupied++;
                }
            }
            if (iOccupied === GRID_X) {
                iLines++;
                aFullRows.push(iRow);
                let iDelay = DELAY_CELL_DESTROY_MS;
                for (let iCol = 0; iCol < GRID_X; iCol++) {
                    this._aBoard[iRow][iCol].occupied = false;
                    this._animCellDestroy(this._aBoard[iRow][iCol], iDelay);
                    iDelay += DELAY_CELL_DESTROY_MS;
                }
                iTotalDelay = iDelay;
            }
        }

        if (iLines > 0) {
            this._bAnimFullLines = true;
            playSound("delete_lines", 1, 0);
            iTotalDelay += 2 * CELL_DESTROY_MS;
            createjs.Tween.get(this).wait(iTotalDelay).call(() => {
                s_oGame.calculateScore(iLines);
                s_oGame.checkForNewLevel(iLines);
                this.checkEmptyRowForFall(aFullRows);
                this._bAnimFullLines = false;
            });
        }
    }

    _animCellDestroy(oSlot, iDelay) {
        const oCell = oSlot.cell;
        oSlot.cell = null;
        oCell.changeState(1);
        createjs.Tween.get(oCell.getSprite()).wait(iDelay)
            .to({ scaleX: 0, scaleY: 0 }, CELL_DESTROY_MS, createjs.Ease.cubicOut)
            .call(() => oCell.unload());
    }

    /* Shifts everything above each cleared row one row down, then animates
       the sprites to their new positions. */
    checkEmptyRowForFall(aFullRows) {
        for (let i = 0; i < aFullRows.length; i++) {
            for (let iCol = 0; iCol < GRID_X; iCol++) {
                for (let iRow = aFullRows[i] - 1; iRow > -1; iRow--) {
                    if (this._aBoard[iRow][iCol].occupied === true) {
                        this._aBoard[iRow][iCol].occupied = false;
                        this._aBoard[iRow + 1][iCol].cell = this._aBoard[iRow][iCol].cell;
                        this._aBoard[iRow][iCol].cell = null;
                        this._aBoard[iRow + 1][iCol].occupied = true;
                    }
                }
            }
        }

        let iDelay = 0;
        for (let iCol = GRID_X - 1; iCol > -1; iCol--) {
            for (let iRow = GRID_Y - 1; iRow > -1; iRow--) {
                if (this._aBoard[iRow][iCol].occupied === true) {
                    const oSlot = this._aBoard[iRow][iCol];
                    oSlot.cell.setChildIndex(this.getChildID(iRow, iCol));
                    createjs.Tween.get(oSlot.cell.getSprite()).wait(iDelay)
                        .to({ y: oSlot.y }, LINE_DOWN_TIME, createjs.Ease.cubicOut);
                    iDelay += DELAY_LINE_DOWN;
                }
            }
        }
    }

    unload() {
        createjs.Tween.removeTweens(this);
        for (let iRow = 0; iRow < GRID_Y; iRow++) {
            for (let iCol = 0; iCol < GRID_X; iCol++) {
                if (this._aBoard[iRow][iCol].occupied && this._aBoard[iRow][iCol].cell) {
                    this._aBoard[iRow][iCol].cell.unload();
                }
                if (this._aBoard[iRow][iCol].childID) {
                    this._aBoard[iRow][iCol].childID.unload();
                }
            }
        }
        this._aBoard = null;
        s_oGameField = null;
    }
}

/* ================================ CGame ================================ */

class CGame {
    constructor(oOptions) {
        LEVEL_UP_LINES = oOptions.level_up_lines;
        MIN_REFRESH_GAME = oOptions.min_refresh_game;
        SCORE_LINE = oOptions.score_line;
        TIME_REFRESH_GAME = oOptions.start_refresh_game;
        STEP_DECREASE = oOptions.step_decrease_refresh_game;
        BLOCKS_OCCURENCE = oOptions.blocks_occurence;
        NUM_LEVEL_FOR_ADS = oOptions.num_levels_for_ads;
        TIME_REFRESH_GAME_KEY_DOWN = MIN_REFRESH_GAME * 1000;

        this._fStepDecreaseStart = oOptions.step_decrease_refresh_game;
        s_oGame = this;
        this._init();
    }

    _init() {
        setVolume(s_oSoundTrack, 0.4);
        this._bPause = true;

        this._oBg = createBitmap(s_oSpriteLibrary.getSprite("bg_game"));
        s_oStage.addChild(this._oBg);

        this._oEdges = new CEdges();
        this._oGameContainer = new createjs.Container();
        s_oStage.addChild(this._oGameContainer);

        this._bKeyDown = false;
        this._bDownPressed = false;
        this._bDirHeld = false;
        this._fnDirRepeat = null;

        this._oField = new CGameField();

        this._iScore = 0;
        this._iLevel = 0;
        this._iLines = 0;
        this._iLinesForLevel = 0;
        this._fRefresh = TIME_REFRESH_GAME;
        this._iTimeToStep = this._fRefresh * 1000;
        this._fDirTimer = TIME_REFRESH_DIRECTION;

        /* Weighted bag: each block type appears BLOCKS_OCCURENCE[type] times,
           so drawing a random entry follows the configured distribution. */
        this._aBlockBag = [];
        for (let i = 0; i < BLOCKS_TYPE.length; i++) {
            for (let j = 0; j < BLOCKS_OCCURENCE[i]; j++) {
                this._aBlockBag.push(i);
            }
        }

        this.createBlock(this._randomType());
        this._iNextType = this._randomType();

        this._oInterface = new CInterface(this._iNextType);
        this._oInterface.refreshLevel(this._iLevel + 1);
        this._oEdges.createIEdge();

        s_oMain.trigger("start_level", 1);
        this._oInterface.showHelpPanel();

        if (!s_bMobile) {
            this._fnKeyDown = (evt) => this._onKeyDown(evt);
            this._fnKeyUp = (evt) => this._onKeyUp(evt);
            document.addEventListener("keydown", this._fnKeyDown);
            document.addEventListener("keyup", this._fnKeyUp);
        }
    }

    _onKeyDown(evt) {
        const szKey = evt.key;
        if (szKey !== "ArrowLeft" && szKey !== "ArrowRight" &&
            szKey !== "ArrowUp" && szKey !== "ArrowDown") {
            return;
        }
        evt.preventDefault();
        if (!this._bKeyDown && !this._bPause && !this._oField.isAnimFullLines()) {
            if (szKey === "ArrowLeft") {
                this.onLeft();
                this._bKeyDown = true;
            } else if (szKey === "ArrowRight") {
                this.onRight();
                this._bKeyDown = true;
            } else if (szKey === "ArrowUp") {
                this.onUp();
                this._bKeyDown = true;
            }
        }
        if (szKey === "ArrowDown" && !this._bDownPressed && !this._bPause) {
            this.onDown();
        }
    }

    _onKeyUp(evt) {
        const szKey = evt.key;
        if (szKey === "ArrowLeft" || szKey === "ArrowRight") {
            this._bKeyDown = false;
            this.dirKeyUp();
        } else if (szKey === "ArrowUp") {
            this._bKeyDown = false;
        } else if (szKey === "ArrowDown" && this._bDownPressed) {
            this.onDownKeyUp();
        }
    }

    _randomType() {
        return this._aBlockBag[Math.floor(Math.random() * this._aBlockBag.length)];
    }

    createBlock(iType) {
        this._oCurBlock = new CBlock(iType, s_oSpriteLibrary.getSprite(`cell_${iType}`),
            this._oGameContainer);
    }

    getContainerGame() { return this._oGameContainer; }
    setPause(bPause) { this._bPause = bPause; }

    _onExitHelpPanel() {
        this.setPause(false);
        this._oInterface.unloadHelp();
    }

    onExit() {
        setVolume(s_oSoundTrack, 1);
        this.unload();
        s_oMain.gotoMenu();
        s_oMain.trigger("end_level", 1);
        s_oMain.trigger("end_session");
        s_oMain.trigger("show_interlevel_ad");
    }

    restartGame() {
        this._oField.unload();
        this._oGameContainer.removeAllChildren();
        this._oCurBlock = null;
        this._bKeyDown = false;
        this._bDownPressed = false;
        this._bDirHeld = false;

        STEP_DECREASE = this._fStepDecreaseStart;
        this._oField = new CGameField();
        this._iNextType = this._randomType();
        this._oInterface.refreshNextBlock(this._iNextType);
        this.createBlock(this._randomType());

        this._fRefresh = TIME_REFRESH_GAME;
        this._iTimeToStep = this._fRefresh * 1000;
        this._iScore = 0;
        this._iLevel = 0;
        this._iLines = 0;
        this._iLinesForLevel = 0;
        this._oInterface.refreshLevel(this._iLevel + 1);
        this._oInterface.refreshLines(this._iLines);
        this._oInterface.refreshScore(this._iScore);
        this._bPause = false;
    }

    unload() {
        if (!s_bMobile) {
            document.removeEventListener("keydown", this._fnKeyDown);
            document.removeEventListener("keyup", this._fnKeyUp);
        }
        this._oField.unload();
        this._oInterface.unload();
        createjs.Tween.removeAllTweens();
        s_oStage.removeAllChildren();
        s_oGame = null;
    }

    onLeft() {
        if (this._oCurBlock.getReplace()) {
            return;
        }
        this._fnDirRepeat = this.onLeft;
        this._bDirHeld = true;
        this._fDirTimer = TIME_REFRESH_DIRECTION;
        if (this._oCurBlock.getCol() > 0 && !this._oField.checkDirection(this._oCurBlock, LEFT)) {
            this._oCurBlock.setCol(this._oCurBlock.getCol() - 1);
            this._oCurBlock.refreshCellPosition();
        }
    }

    onRight() {
        if (this._oCurBlock.getReplace()) {
            return;
        }
        this._fnDirRepeat = this.onRight;
        this._bDirHeld = true;
        this._fDirTimer = TIME_REFRESH_DIRECTION;
        if (this._oCurBlock.getCol() < GRID_X - this._oCurBlock.getWidth() &&
            !this._oField.checkDirection(this._oCurBlock, RIGHT)) {
            this._oCurBlock.setCol(this._oCurBlock.getCol() + 1);
            this._oCurBlock.refreshCellPosition();
        }
    }

    onUp() {
        if (this._oCurBlock.getReplace()) {
            return;
        }
        playSound("shift_piece", 1, 0);
        this._oCurBlock.setOrientation(this._oCurBlock.getOrientation() + 90);
        this._oCurBlock.refreshCellPosition();
    }

    onDown() {
        this._bDownPressed = true;
        if (!this._oCurBlock.getReplace()) {
            this._oCurBlock.down();
        }
        this._iTimeToStep = TIME_REFRESH_GAME_KEY_DOWN;
    }

    onDownKeyUp() {
        this._bDownPressed = false;
        this._iTimeToStep = this._fRefresh * 1000;
    }

    dirKeyUp() {
        this._bDirHeld = false;
    }

    calculateScore(iLines) {
        this.addScore(SCORE_LINE[iLines - 1] * (this._iLevel + 1));
    }

    addScore(iValue) {
        this._iScore += iValue;
        this._oInterface.refreshScore(this._iScore);
    }

    checkForNewLevel(iLines) {
        this._iLines += iLines;
        this._iLinesForLevel += iLines;
        this._oInterface.refreshLines(this._iLines);
        if (this._iLinesForLevel >= LEVEL_UP_LINES) {
            this._iLevel++;
            this._iLinesForLevel -= LEVEL_UP_LINES;
            this._oInterface.refreshLevel(this._iLevel + 1);
            const fNewRefresh = this._fRefresh - STEP_DECREASE;
            if (fNewRefresh >= MIN_REFRESH_GAME) {
                this._fRefresh = fNewRefresh;
            }
            STEP_DECREASE = Math.max(STEP_DECREASE - 0.05, 0.05);
        }
    }

    gameOver() {
        this.setPause(true);
        const oSound = playSound("game_over", 1, 0);
        if (s_oSoundTrack) {
            s_oSoundTrack.volume = 0;
            if (oSound) {
                oSound.on("complete", () => {
                    setVolume(s_oSoundTrack, 0.4);
                }, null, true);
            } else {
                setVolume(s_oSoundTrack, 0.4);
            }
        }
        s_oMain.trigger("end_level", 1);
        this._oInterface.gameOver(this._iScore, this._iLevel + 1, this._iLines);
    }

    update() {
        if (this._bPause || this._oField.isAnimFullLines()) {
            return;
        }

        /* The active block landed: spawn the next one. */
        if (this._oCurBlock.getReplace()) {
            this.createBlock(this._iNextType);
            this._iNextType = this._randomType();
            this._oInterface.refreshNextBlock(this._iNextType);
            if (this._oField.checkDirection(this._oCurBlock)) {
                this.gameOver();
                return;
            }
        }

        if (this._iTimeToStep < 0) {
            this._oCurBlock.down();
            this._iTimeToStep = this._bDownPressed ? TIME_REFRESH_GAME_KEY_DOWN : this._fRefresh * 1000;
        } else {
            this._iTimeToStep -= s_iTimeElaps;
        }

        if (this._fDirTimer < 0) {
            this._fDirTimer = TIME_REFRESH_DIRECTION;
            if (this._bDirHeld && this._fnDirRepeat) {
                this._fnDirRepeat.call(this);
            }
        } else if (this._bDirHeld) {
            this._fDirTimer -= FPS_TIME;
        }
    }
}

/* ====================== Canvas scaling & bootstrap ===================== */

/* Scales the fixed-size canvas to fill the window ("cover" fit), cropping at
   most EDGEBOARD_X/Y logical pixels per side. The resulting crop offsets are
   passed to the UI so buttons stay inside the visible area. */
function sizeHandler() {
    const oCanvas = document.getElementById("canvas");
    if (!oCanvas) {
        return;
    }

    const iWinW = window.innerWidth;
    const iWinH = window.innerHeight;

    let fScale = Math.min(iWinH / CANVAS_HEIGHT, iWinW / CANVAS_WIDTH);
    let fDispW = CANVAS_WIDTH * fScale;
    let fDispH = CANVAS_HEIGHT * fScale;

    /* Expand from "contain" to "cover". */
    if (fDispH < iWinH) {
        const fDiff = iWinH - fDispH;
        fDispH += fDiff;
        fDispW += (CANVAS_WIDTH / CANVAS_HEIGHT) * fDiff;
    } else if (fDispW < iWinW) {
        const fDiff = iWinW - fDispW;
        fDispW += fDiff;
        fDispH += (CANVAS_HEIGHT / CANVAS_WIDTH) * fDiff;
    }

    let fTop = (iWinH - fDispH) / 2;
    let fLeft = (iWinW - fDispW) / 2;
    let fRatio = CANVAS_WIDTH / fDispW;

    /* Too much cropped away: fall back to the maximum allowed crop. */
    if (fLeft * fRatio < -EDGEBOARD_X || fTop * fRatio < -EDGEBOARD_Y) {
        fScale = Math.min(iWinH / (CANVAS_HEIGHT - 2 * EDGEBOARD_Y),
            iWinW / (CANVAS_WIDTH - 2 * EDGEBOARD_X));
        fDispW = CANVAS_WIDTH * fScale;
        fDispH = CANVAS_HEIGHT * fScale;
        fTop = (iWinH - fDispH) / 2;
        fLeft = (iWinW - fDispW) / 2;
        fRatio = CANVAS_WIDTH / fDispW;
    }

    s_iOffsetX = fLeft < 0 ? -fLeft * fRatio : 0;
    s_iOffsetY = fTop < 0 ? -fTop * fRatio : 0;

    if (s_oInterface !== null) {
        s_oInterface.refreshButtonPos(s_iOffsetX, s_iOffsetY);
    }
    if (s_oMenu !== null) {
        s_oMenu.refreshButtonPos(s_iOffsetX, s_iOffsetY);
    }

    oCanvas.style.width = `${fDispW}px`;
    oCanvas.style.height = `${fDispH}px`;
    oCanvas.style.top = `${Math.min(fTop, 0)}px`;
    oCanvas.style.left = `${fLeft}px`;
}

window.addEventListener("resize", sizeHandler);
window.addEventListener("orientationchange", sizeHandler);
if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", sizeHandler);
}

/* CTL-Arcade iframe API hooks. */
function ctlArcadeResume() {
    if (s_oMain !== null) {
        s_oMain.startUpdate();
    }
}

function ctlArcadePause() {
    if (s_oMain !== null) {
        s_oMain.stopUpdate();
    }
}
