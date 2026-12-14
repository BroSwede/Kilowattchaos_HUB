// Ported from Eric's BioBuzzXR project (web/src/code/transpile.ts) and extended for the game: enums, imports,
// init_loop(), the library classes in libs.js and calls that take robot time (Actions.runBlocking).
/**
 * Java-subset compiler for the game: FTC-style OpMode source in, a JavaScript generator out.
 *
 * Why a real parser rather than regexes: Java's int division, "lossy conversion" errors and undeclared-name errors all
 * need types and scopes, and those mistakes are exactly what the students have to learn. Every student identifier is
 * prefixed (v_, f_, m_), so the output can only reach the `$` runtime it is handed, never a browser global.
 * Every loop iteration asks `$.loop()` whether to hand control back, so `while (true) {}` cannot freeze the tab.
 */
export class JavaCompileError extends Error {
    line;
    col;
    hint;
    constructor(line, col, message, hint) { super(message); this.line = line; this.col = col; this.hint = hint; }
}
const OPS = [">>>=", "<<=", ">>=", ">>>", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", "::", "->", "+", "-", "*", "/", "%", "=", "<", ">", "!", "~", "?", ":", ";", ",", ".", "(", ")", "{", "}", "[", "]", "&", "|", "^", "@"];
const MODIFIERS = new Set(["public", "private", "protected", "static", "final", "abstract", "synchronized", "volatile", "transient"]);
const PRIMS = { int: "int", short: "int", byte: "int", long: "long", double: "double", float: "double", boolean: "boolean", char: "char", Integer: "int", Long: "long", Double: "double", Float: "double", Boolean: "boolean" };
const RESERVED = new Set(["if", "else", "for", "while", "do", "return", "break", "continue", "switch", "case", "default", "new", "this", "super", "class", "null", "true", "false", "try", "catch", "finally", "throw", "import", "package", "extends", "implements", "void"]);
const KNOWN_TYPES = new Set(["String", "Object", "var", "DcMotor", "DcMotorEx", "DcMotorSimple", "Servo", "CRServo", "IMU", "IMU.Parameters", "WebcamName", "ElapsedTime", "AprilTagDetection", "AprilTagProcessor", "VisionPortal", "List", "ArrayList", "Telemetry", "Gamepad", "HardwareMap", "YawPitchRollAngles", "AngleUnit", "RevHubOrientationOnRobot", "AprilTagPoseFtc"]);
/** names reachable as `$.c.Name` */
const STATICS = new Set(["Math", "String", "Integer", "Double", "Boolean", "Range", "DcMotor", "DcMotorEx", "DcMotorSimple", "Servo", "CRServo", "IMU", "WebcamName", "AngleUnit", "RevHubOrientationOnRobot", "ElapsedTime", "AprilTagDetection", "AprilTagProcessor", "VisionPortal", "Telemetry", "Gamepad"]);
const NEWABLE = new Set(["ElapsedTime", "ArrayList", "IMU.Parameters", "RevHubOrientationOnRobot", "AprilTagProcessor.Builder", "VisionPortal.Builder"]);
const GLOBALS = { hardwareMap: "HardwareMap", gamepad1: "Gamepad", gamepad2: "Gamepad", telemetry: "Telemetry" };
/** inherited LinearOpMode / OpMode methods: return type, and whether they take simulated time */
const INHERITED = {
    sleep: { ret: "void", gen: true }, waitForStart: { ret: "void", gen: true }, idle: { ret: "void", gen: true },
    opModeIsActive: { ret: "boolean" }, opModeInInit: { ret: "boolean" }, isStarted: { ret: "boolean" }, isStopRequested: { ret: "boolean" },
    getRuntime: { ret: "double" }, resetRuntime: { ret: "void" }, requestOpModeStop: { ret: "void" }, terminateOpModeNow: { ret: "void" },
};
const MATH_DOUBLE = new Set(["sqrt", "pow", "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "toRadians", "toDegrees", "floor", "ceil", "hypot", "log", "log10", "exp", "random", "signum", "cbrt", "rint"]);
const MATH_SAME = new Set(["abs", "max", "min"]);
/** library return types by method name */
const RET = {
    getCurrentPosition: "int", getTargetPosition: "int", size: "int", intValue: "int",
    getPower: "double", getVelocity: "double", getPosition: "double", getCurrent: "double", getYaw: "double", getPitch: "double", getRoll: "double", seconds: "double", milliseconds: "double", time: "double", clip: "double", doubleValue: "double", parseDouble: "double", toMm: "double", toCm: "double", toInches: "double", toMeters: "double", fromMm: "double", fromInches: "double", fromUnit: "double", toUnit: "double", toRadians: "double", toDegrees: "double", normalize: "double", getVoltage: "double",
    isBusy: "boolean", isEmpty: "boolean", equals: "boolean", contains: "boolean", isMotorEnabled: "boolean",
    getRobotYawPitchRollAngles: "YawPitchRollAngles", getDetections: "List<AprilTagDetection>", format: "String", valueOf: "String", toString: "String", getDeviceName: "String",
    parseInt: "int",
};
const FIELD_T = {
    left_stick_x: "double", left_stick_y: "double", right_stick_x: "double", right_stick_y: "double", left_trigger: "double", right_trigger: "double",
    id: "int", range: "double", bearing: "double", elevation: "double", x: "double", y: "double", z: "double", yaw: "double", pitch: "double", roll: "double", ftcPose: "AprilTagPoseFtc",
};
const GAMEPAD_BOOL = new Set(["a", "b", "x", "y", "dpad_up", "dpad_down", "dpad_left", "dpad_right", "left_bumper", "right_bumper", "back", "start", "guide", "left_stick_button", "right_stick_button"]);
export function tokenize(src) {
    const toks = [];
    let i = 0, line = 1, lineStart = 0;
    const col = () => i - lineStart + 1;
    while (i < src.length) {
        const c = src[i];
        if (c === "\n") {
            line++;
            i++;
            lineStart = i;
            continue;
        }
        if (c === " " || c === "\t" || c === "\r") {
            i++;
            continue;
        }
        if (c === "/" && src[i + 1] === "/") {
            while (i < src.length && src[i] !== "\n")
                i++;
            continue;
        }
        if (c === "/" && src[i + 1] === "*") {
            const startLine = line;
            i += 2;
            while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
                if (src[i] === "\n") {
                    line++;
                    lineStart = i + 1;
                }
                i++;
            }
            if (i >= src.length)
                throw new JavaCompileError(startLine, 1, "This comment starts with /* but never ends.", "Close it with */");
            i += 2;
            continue;
        }
        if (c === '"' || c === "'") {
            const startCol = col();
            let out = "";
            i++;
            while (i < src.length && src[i] !== c) {
                if (src[i] === "\n")
                    break;
                if (src[i] === "\\") {
                    i++;
                    const e = src[i];
                    out += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "\r" : e === "0" ? "\0" : e;
                    i++;
                }
                else
                    out += src[i++];
            }
            if (src[i] !== c)
                throw new JavaCompileError(line, startCol, c === '"' ? "This text never ends: it needs a closing quote \" on the same line." : "This character needs a closing quote '.");
            i++;
            if (c === "'" && out.length !== 1)
                throw new JavaCompileError(line, startCol, "Single quotes hold exactly one character. Text uses double quotes.", `Try "${out}"`);
            toks.push({ t: c === '"' ? "str" : "char", v: out, line, col: startCol });
            continue;
        }
        if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
            const startCol = col();
            let j = i;
            if (src[i] === "0" && /[xX]/.test(src[i + 1] ?? "")) {
                j += 2;
                while (/[0-9a-fA-F_]/.test(src[j] ?? ""))
                    j++;
            }
            else {
                while (/[0-9_]/.test(src[j] ?? ""))
                    j++;
                if (src[j] === "." && /[0-9]/.test(src[j + 1] ?? "")) {
                    j++;
                    while (/[0-9_]/.test(src[j] ?? ""))
                        j++;
                }
                else if (src[j] === ".")
                    j++;
                if (/[eE]/.test(src[j] ?? "") && /[0-9+-]/.test(src[j + 1] ?? "")) {
                    j += 2;
                    while (/[0-9]/.test(src[j] ?? ""))
                        j++;
                }
            }
            let text = src.slice(i, j).replaceAll("_", "");
            let numType = /[.eE]/.test(text) && !/^0[xX]/.test(text) ? "double" : "int";
            const suf = src[j];
            if (suf && /[fFdD]/.test(suf)) {
                numType = "double";
                j++;
            }
            else if (suf && /[lL]/.test(suf)) {
                numType = "long";
                j++;
            }
            if (text.endsWith("."))
                text += "0";
            toks.push({ t: "num", v: text, line, col: startCol, numType });
            i = j;
            continue;
        }
        if (/[A-Za-z_$]/.test(c)) {
            let j = i;
            while (/[A-Za-z0-9_$]/.test(src[j] ?? ""))
                j++;
            toks.push({ t: "id", v: src.slice(i, j), line, col: col() });
            i = j;
            continue;
        }
        const op = OPS.find((o) => src.startsWith(o, i));
        if (!op)
            throw new JavaCompileError(line, col(), `Java doesn't use the character "${c}" here.`);
        toks.push({ t: "op", v: op, line, col: col() });
        i += op.length;
    }
    toks.push({ t: "eof", v: "end of file", line, col: col() });
    return toks;
}
/** Libraries add their class names here before compiling: types that can be declared, names reachable as $.c.Name,
 *  classes that can be created with new, static calls that take robot time, and return types by method name. */
const BLOCKING = new Set();
export function extend({ types = [], statics = [], newable = [], blocking = [], ret = {}, gamepad = [] } = {}) {
    for (const t of types) KNOWN_TYPES.add(t);
    for (const t of statics) { STATICS.add(t); KNOWN_TYPES.add(t); }
    for (const t of newable) { NEWABLE.add(t); KNOWN_TYPES.add(t.split(".")[0]); }
    for (const t of blocking) BLOCKING.add(t);
    for (const t of gamepad) GAMEPAD_BOOL.add(t);
    Object.assign(RET, ret);
}
const numeric = (t) => t === "int" || t === "long" || t === "double" || t === "char";
const intLike = (t) => t === "int" || t === "long" || t === "char";
const known = (t) => t !== "unknown";
const promote = (a, b) => !known(a) || !known(b) ? "unknown" : a === "double" || b === "double" ? "double" : a === "long" || b === "long" ? "long" : "int";
const editDistance = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++)
        d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++)
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
};
class Compiler {
    toks;
    p = 0;
    scopes = [];
    methods = [];
    fields = [];
    className = "";
    retType = "void";
    loopDepth = 0;
    enums = {};
    imported = new Set();
    statics = {};          // import static a.b.Class.NAME; -> NAME: ["Class", "NAME"]
    constructor(src) {
        this.toks = tokenize(src);
        for (let i = 0; i + 1 < this.toks.length; i++) if (this.toks[i].t === "id" && this.toks[i].v === "enum" && this.toks[i + 1].t === "id") this.enums[this.toks[i + 1].v] = [];
    }
    get tok() { return this.toks[this.p]; }
    at(k = 0) { return this.toks[Math.min(this.p + k, this.toks.length - 1)]; }
    is(v, k = 0) { const t = this.at(k); return (t.t === "op" || t.t === "id") && t.v === v; }
    eat(v) { if (this.is(v)) {
        this.p++;
        return true;
    } return false; }
    err(msg, hint, t = this.tok) { throw new JavaCompileError(t.line, t.col, msg, hint); }
    prev() { return this.toks[Math.max(0, this.p - 1)]; }
    expect(v, what) {
        if (this.is(v))
            return this.toks[this.p++];
        if (v === ";") {
            const pv = this.prev();
            this.err("You're missing a semicolon ; at the end of this line.", undefined, pv);
        }
        const pv = this.prev();
        if (this.tok.t === "eof")
            this.err(v === "}" ? "A { was opened but never closed. Your code needs one more }." : `The code ended early: I expected ${what ?? `"${v}"`}.`, undefined, pv);
        this.err(`I expected ${what ?? `"${v}"`} here, but found "${this.tok.v}".`);
    }
    ident(what = "a name") {
        const t = this.tok;
        if (t.t !== "id")
            this.err(`I expected ${what} here, but found "${t.v}".`);
        if (RESERVED.has(t.v))
            this.err(`"${t.v}" is a Java keyword, so it can't be used as ${what}.`);
        this.p++;
        return t.v;
    }
    skipAnnotation() {
        this.p++; // @
        let name = this.ident("an annotation name");
        while (this.eat("."))
            name = this.ident();
        let opName;
        if (this.is("(")) {
            let depth = 0;
            do {
                if (this.is("("))
                    depth++;
                if (this.is(")"))
                    depth--;
                if (this.tok.t === "str" && opName === undefined)
                    opName = this.tok.v;
                if (this.tok.t === "eof")
                    this.err("This annotation never closes its ( bracket.");
                this.p++;
            } while (depth > 0);
        }
        return name === "TeleOp" || name === "Autonomous" ? opName ?? name : undefined;
    }
    skipMods() { for (;;) {
        if (this.is("@")) {
            this.skipAnnotation();
            continue;
        }
        if (this.tok.t === "id" && MODIFIERS.has(this.tok.v)) {
            this.p++;
            continue;
        }
        return;
    } }
    // ---------- types
    typeName(name) {
        if (PRIMS[name])
            return PRIMS[name];
        if (KNOWN_TYPES.has(name))
            return name;
        if (STATICS.has(name))
            return name;
        if (name === this.className || this.enums[name] || this.imported.has(name))
            return name;
        const all = [...KNOWN_TYPES, ...Object.keys(PRIMS)];
        const ci = all.find((k) => k.toLowerCase() === name.toLowerCase());
        if (ci)
            this.err(`Java cares about capital letters: "${name}" should be "${ci}".`);
        this.err(`I don't know the type "${name}".`, this.suggest(name, all));
    }
    tryType() {
        const start = this.p;
        if (this.tok.t !== "id" || (RESERVED.has(this.tok.v) && this.tok.v !== "void"))
            return undefined;
        let name = this.tok.v;
        this.p++;
        while (this.is(".") && this.at(1).t === "id") {
            this.p++;
            name += "." + this.tok.v;
            this.p++;
        }
        const last = name.split(".").pop();
        let t = PRIMS[name] ?? (KNOWN_TYPES.has(name) ? name : KNOWN_TYPES.has(last) ? last : name);
        if (this.is("<")) {
            let depth = 0, inner = "";
            do {
                const v = this.tok.v;
                if (v === "<")
                    depth++;
                else if (v === ">")
                    depth--;
                else if (v === ">>")
                    depth -= 2;
                else if (this.tok.t === "id" || v === "," || v === "." || v === "?")
                    inner += v;
                else {
                    this.p = start;
                    return undefined;
                }
                this.p++;
            } while (depth > 0);
            t = `${t}<${inner}>`;
        }
        while (this.is("[") && this.is("]", 1)) {
            this.p += 2;
            t += "[]";
        }
        return t;
    }
    checkType(t, tok) {
        const base = t.replace(/\[\]/g, "").replace(/<.*>/, "");
        if (base === "void")
            return;
        const save = this.p;
        this.p = this.toks.indexOf(tok);
        if (base.includes(".") && !KNOWN_TYPES.has(base)) {
            this.p = save;
            return;
        }
        this.typeName(base);
        this.p = save;
    }
    suggest(name, pool) {
        let best, bestD = 3;
        for (const s of pool) {
            if (s.toLowerCase() === name.toLowerCase())
                return `Did you mean "${s}"? Capital letters matter in Java.`;
            const d = editDistance(name, s);
            if (d < bestD) {
                best = s;
                bestD = d;
            }
        }
        return best ? `Did you mean "${best}"?` : undefined;
    }
    // ---------- scopes
    push() { this.scopes.push(new Map()); }
    pop() { this.scopes.pop(); }
    declare(name, type, tok) {
        for (const s of this.scopes)
            if (s.has(name))
                this.err(`"${name}" already exists in this method. Pick a different name, or drop the type to reuse it.`, `Reuse it with: ${name} = ...;`, tok);
        this.scopes[this.scopes.length - 1].set(name, type);
    }
    local(name) { for (let i = this.scopes.length - 1; i >= 0; i--) {
        const t = this.scopes[i].get(name);
        if (t)
            return t;
    } return undefined; }
    namesInScope() { return [...this.scopes.flatMap((s) => [...s.keys()]), ...this.fields.map((f) => f.name), ...this.methods.map((m) => m.name), ...Object.keys(INHERITED), ...Object.keys(GLOBALS), ...STATICS]; }
    // ---------- compilation unit
    compile() {
        let opModeName;
        for (;;) {
            if (this.is("package") || this.is("import")) {
                const imp = this.is("import");
                const isStatic = imp && this.is("static", 1), path = [];
                while (!this.is(";") && this.tok.t !== "eof") {
                    if (this.tok.t === "id") path.push(this.tok.v); else if (this.is("*")) path.push("*");
                    this.p++;
                }
                if (isStatic) {
                    // keep the path from the first class the game knows: DcMotor.ZeroPowerBehavior.BRAKE
                    const from = path.findIndex((n) => STATICS.has(n));
                    if (from >= 0 && path[path.length - 1] !== "*") this.statics[path[path.length - 1]] = path.slice(from);
                    this.expect(";");
                    continue;
                }
                if (imp && this.prev().t === "id") this.imported.add(this.prev().v);
                this.expect(";");
                continue;
            }
            if (this.is("@")) {
                opModeName = this.skipAnnotation() ?? opModeName;
                continue;
            }
            if (this.tok.t === "id" && MODIFIERS.has(this.tok.v)) {
                this.p++;
                continue;
            }
            break;
        }
        for (const t of this.toks.slice(this.p)) {
            if (t.t === "op" && t.v === "->") throw new JavaCompileError(t.line, t.col, "Lambdas ( -> ) are not in the tester yet.", "Write the same steps in a normal method and call it.");
            if (t.t === "op" && t.v === "::") throw new JavaCompileError(t.line, t.col, "Method references ( :: ) are not in the tester yet.", "Call the method directly instead.");
        }
        if (!this.is("class"))
            this.err("Your program needs a class, like: public class MyOpMode extends LinearOpMode { ... }");
        this.p++;
        this.className = this.ident("a class name");
        if (!this.eat("extends"))
            this.err(`"${this.className}" needs to extend an FTC class.`, `Write: public class ${this.className} extends LinearOpMode {`);
        const base = this.ident("LinearOpMode or OpMode");
        if (base !== "LinearOpMode" && base !== "OpMode")
            this.err(`The game runs classes that extend LinearOpMode or OpMode, not "${base}".`, /Command|NextFTC/.test(base) ? "Command-based OpModes are not in the game yet. A LinearOpMode or OpMode with the same steps will run." : this.suggest(base, ["LinearOpMode", "OpMode"]), this.prev());
        this.expect("{", "the { that opens your class");
        while (!this.is("}")) {
            if (this.tok.t === "eof")
                this.expect("}");
            this.member();
        }
        this.p++;
        const fieldInit = this.fields.flatMap((f) => this.emitFieldInit(f)).join("\n");
        const fieldDecl = this.fields.map((f) => `f_${f.name}: ${this.defaultValue(f.type)}`);
        const methodCode = this.methods.map((m) => this.emitMethod(m));
        const has = (n, arity = 0) => this.methods.some((m) => m.name === n && m.params.length === arity);
        const call = (n) => (has(n) ? `yield* s.m_${n}_0();` : "");
        const kind = base === "LinearOpMode" ? "linear" : "iterative";
        if (kind === "linear" && !has("runOpMode"))
            throw new JavaCompileError(1, 1, "A LinearOpMode needs a method: public void runOpMode()");
        if (kind === "iterative" && (!has("init") || !has("loop")))
            throw new JavaCompileError(1, 1, "An OpMode needs two methods: public void init() and public void loop()");
        const main = kind === "linear"
            ? `yield* fields(); yield* s.m_runOpMode_0();`
            : `yield* fields(); ${call("init")} ${has("init_loop") ? "while ($.opModeInInit()) { yield* s.m_init_loop_0(); $.endLoop(); yield; }" : ""} yield* $.waitForStart(); ${call("start")}
         while ($.opModeIsActive()) { yield* s.m_loop_0(); $.endLoop(); yield; }
         ${call("stop")}`;
        const js = `"use strict";
const s = { ${[...fieldDecl, ...methodCode].join(",\n")} };
function* fields() { ${fieldInit} }
return { *main() { ${main} } };`;
        return { js, kind, className: this.className, opModeName };
    }
    defaultValue(t) { return t === "boolean" ? "false" : numeric(t) ? "0" : "null"; }
    member() {
        this.skipMods();
        if (this.is("enum")) {
            this.p++;
            const en = this.ident("a name for the enum");
            this.expect("{");
            const list = this.enums[en] = [];
            while (!this.is("}")) { list.push(this.ident("an enum value")); if (this.is("(")) this.err("Enum values with inputs are not in the game yet. Plain names work: IDLE, DRIVE, SHOOT"); if (!this.eat(",")) break; }
            this.eat(";");
            this.expect("}");
            this.eat(";");
            return;
        }
        if (this.is("class") || this.is("interface"))
            this.err("The game supports one class per program, so inner classes aren't available here. Use methods instead.");
        const tt = this.tok;
        if (this.tok.t === "id" && this.tok.v === this.className && this.is("(", 1))
            this.err("Constructors aren't needed in an OpMode. Put setup code in init() or runOpMode().");
        const type = this.tryType();
        if (!type)
            this.err(`I expected a field or method here, but found "${this.tok.v}".`);
        this.checkType(type, tt);
        const nameTok = this.tok;
        const name = this.ident("a name");
        if (this.is("(")) {
            this.p++;
            const params = [];
            while (!this.is(")")) {
                this.eat("final");
                const ptTok = this.tok;
                const pt = this.tryType();
                if (!pt)
                    this.err("Each method input needs a type and a name, like: double power");
                this.checkType(pt, ptTok);
                params.push({ type: pt, name: this.ident("an input name") });
                if (!this.eat(","))
                    break;
            }
            this.expect(")", 'a closing ")"');
            if (this.eat("throws")) {
                this.ident();
                while (this.eat(","))
                    this.ident();
            }
            if (!this.is("{"))
                this.expect("{", `the { that starts ${name}()`);
            const body = this.p;
            this.skipBlock();
            const key = `${name}_${params.length}`;
            if (this.methods.some((m) => m.key === key))
                this.err(`You have two methods called ${name}() with the same inputs.`, undefined, nameTok);
            this.methods.push({ name, ret: type, params, body, line: nameTok.line, key });
            return;
        }
        if (type === "void")
            this.err("Only methods can be void. Did you forget the ( ) after this name?", undefined, nameTok);
        for (let nm = name, nt = nameTok;;) {
            let ft = type;
            while (this.is("[") && this.is("]", 1)) {
                this.p += 2;
                ft += "[]";
            }
            if (this.fields.some((f) => f.name === nm))
                this.err(`You already have a field called "${nm}".`, undefined, nt);
            const f = { name: nm, type: ft, line: nt.line };
            if (this.eat("=")) {
                f.init = this.p;
                this.skipInit();
            }
            this.fields.push(f);
            if (!this.eat(","))
                break;
            nt = this.tok;
            nm = this.ident("a name");
        }
        this.expect(";");
    }
    skipBlock() {
        let depth = 0;
        const start = this.tok;
        do {
            if (this.tok.t === "eof")
                this.err("This { is never closed. Your code needs one more }.", undefined, start);
            if (this.is("{"))
                depth++;
            if (this.is("}"))
                depth--;
            this.p++;
        } while (depth > 0);
    }
    skipInit() {
        let d = 0;
        for (;;) {
            if (this.tok.t === "eof")
                this.err("This line never ends. It needs a semicolon ;", undefined, this.prev());
            if (d === 0 && (this.is(",") || this.is(";")))
                return;
            if (this.is("(") || this.is("{") || this.is("["))
                d++;
            if (this.is(")") || this.is("}") || this.is("]"))
                d--;
            this.p++;
        }
    }
    emitFieldInit(f) {
        if (f.init === undefined)
            return [];
        this.p = f.init;
        this.scopes = [];
        this.push();
        this.retType = "void";
        const v = this.initValue(f.type);
        return [`$.l(${f.line}); s.f_${f.name} = ${v};`];
    }
    emitMethod(m) {
        this.p = m.body;
        this.scopes = [];
        this.push();
        this.retType = m.ret;
        for (const a of m.params)
            this.scopes[0].set(a.name, a.type);
        const body = this.block();
        if (m.ret !== "void" && !/\breturn\b/.test(body))
            throw new JavaCompileError(m.line, 1, `${m.name}() promises to give back a ${m.ret}, but it has no return statement.`);
        return `*m_${m.key}(${m.params.map((a) => `v_${a.name}`).join(", ")}) ${body}`;
    }
    // ---------- statements
    block() {
        this.expect("{");
        this.push();
        const out = [];
        while (!this.is("}")) {
            if (this.tok.t === "eof")
                this.expect("}");
            out.push(this.stmt());
        }
        this.p++;
        this.pop();
        return `{\n${out.join("\n")}\n}`;
    }
    isDecl() {
        const start = this.p;
        this.eat("final");
        const t = this.tryType();
        const yes = !!t && this.tok.t === "id" && !RESERVED.has(this.tok.v) && (this.is("=", 1) || this.is(";", 1) || this.is(",", 1) || this.is(":", 1) || this.is("[", 1) || this.at(1).t === "id" || this.at(1).line > this.tok.line);
        this.p = start;
        return yes;
    }
    localDecl() {
        this.eat("final");
        const tt = this.tok;
        const type = this.tryType();
        this.checkType(type, tt);
        const parts = [];
        do {
            const nt = this.tok;
            const name = this.ident("a variable name");
            let vt = type;
            while (this.is("[") && this.is("]", 1)) {
                this.p += 2;
                vt += "[]";
            }
            let init, resolved = vt;
            if (this.eat("=")) {
                if (vt === "var") {
                    const e = this.expr();
                    resolved = e.t;
                    init = e.c;
                }
                else
                    init = this.initValue(vt);
            }
            this.declare(name, resolved, nt);
            parts.push(init !== undefined ? `v_${name} = ${init}` : `v_${name}`);
        } while (this.eat(","));
        return `let ${parts.join(", ")}`;
    }
    initValue(type) {
        if (this.is("{"))
            return this.arrayInit(type);
        const t = this.tok;
        const e = this.expr();
        return this.coerce(e, type, t);
    }
    arrayInit(type) {
        const el = type.endsWith("[]") ? type.slice(0, -2) : "unknown";
        this.expect("{");
        const items = [];
        while (!this.is("}")) {
            items.push(this.is("{") ? this.arrayInit(el) : this.coerce(this.expr(), el, this.tok));
            if (!this.eat(","))
                break;
        }
        this.expect("}");
        return `[${items.join(", ")}]`;
    }
    /** assignment conversion: Java refuses to silently drop a fraction, and that is worth teaching */
    coerce(e, target, at) {
        if ((target === "int" || target === "long" || target === "char") && e.t === "double")
            this.err(`A ${target} can only hold whole numbers, but this is a decimal.`, `Make it a double, or round on purpose: (${target}) value`, at);
        if (target === "int" && e.t === "long")
            this.err("This value is a long, too big to fit in an int without a cast.", "Use: (int) value", at);
        if (target === "String" && known(e.t) && e.t !== "String" && e.t !== "null")
            this.err(`A String holds text, but this is a ${e.t}.`, `Use: "" + value`, at);
        if ((numeric(target) || target === "boolean") && e.t === "String")
            this.err(`A ${target} can't hold text.`, undefined, at);
        if (target === "boolean" && numeric(e.t))
            this.err(`A boolean is only true or false, but this is a ${e.t}.`, undefined, at);
        if (numeric(target) && e.t === "boolean")
            this.err(`A ${target} holds a number, but this is true/false.`, undefined, at);
        if (numeric(target) && e.t === "null")
            this.err(`A ${target} can't be null.`, undefined, at);
        return e.c;
    }
    cond() {
        this.expect("(", 'a "(" before the condition');
        const t = this.tok;
        const e = this.expr();
        if (e.assign)
            this.err("A single = stores a value. To compare two values use ==", undefined, t);
        if (known(e.t) && e.t !== "boolean")
            this.err(`A condition has to be true or false, but this is a ${e.t}.`, undefined, t);
        this.expect(")", 'a closing ")" after the condition');
        return e.c;
    }
    body() {
        this.loopDepth++;
        let inner;
        if (this.is("{"))
            inner = this.block().slice(1, -1);
        else {
            this.push();
            inner = this.stmt();
            this.pop();
        }
        this.loopDepth--;
        return `{ if ($.loop()) yield;\n${inner}\n}`;
    }
    stmt() {
        const t = this.tok;
        const L = `$.l(${t.line}); `;
        if (t.t === "op") {
            if (this.is("{"))
                return this.block();
            if (this.eat(";"))
                return "";
        }
        if (t.t === "id")
            switch (t.v) {
                case "if": {
                    this.p++;
                    const c = this.cond();
                    let out = `${L}if (${c}) { ${this.stmt()} }`;
                    if (this.eat("else"))
                        out += ` else { ${this.stmt()} }`;
                    return out;
                }
                case "while": {
                    this.p++;
                    const c = this.cond();
                    return `${L}while (${c}) ${this.body()}`;
                }
                case "do": {
                    this.p++;
                    const b = this.body();
                    this.expect("while", '"while" after a do block');
                    const c = this.cond();
                    this.expect(";");
                    return `${L}do ${b} while (${c});`;
                }
                case "for": return L + this.forStmt();
                case "return": {
                    this.p++;
                    if (this.eat(";")) {
                        if (this.retType !== "void")
                            this.err(`This method has to return a ${this.retType}.`, undefined, t);
                        return `${L}return;`;
                    }
                    if (this.retType === "void")
                        this.err("This method is void, so it can't give back a value.", "Remove the value, or change void to a type.", t);
                    const e = this.expr();
                    const c = this.coerce(e, this.retType, t);
                    this.expect(";");
                    return `${L}return ${c};`;
                }
                case "break":
                    this.p++;
                    this.expect(";");
                    return "break;";
                case "continue":
                    this.p++;
                    this.expect(";");
                    return "continue;";
                case "switch": return L + this.switchStmt();
                case "try": return this.tryStmt();
                case "else": this.err('This "else" has no "if" in front of it. Check your { } brackets.');
                // falls through
                case "throw": this.err("throw isn't available in the game.");
            }
        if (this.isDecl()) {
            const d = this.localDecl();
            this.expect(";");
            return `${L}${d};`;
        }
        const e = this.expr();
        if (!e.stmt)
            this.err("This line calculates something but doesn't do anything with it.", "Store it with = or call a method.", t);
        this.expect(";");
        return `${L}${e.c};`;
    }
    forStmt() {
        this.p++;
        this.expect("(", 'a "(" after for');
        this.push();
        let out;
        const start = this.p;
        if (this.isDecl()) {
            this.eat("final");
            const tt = this.tok;
            const type = this.tryType();
            this.checkType(type, tt);
            const nt = this.tok;
            const name = this.ident();
            if (this.eat(":")) {
                const e = this.expr();
                this.expect(")");
                const et = type === "var" ? (e.t.endsWith("[]") ? e.t.slice(0, -2) : (/<(.+)>/.exec(e.t)?.[1] ?? "unknown")) : type;
                this.declare(name, et, nt);
                out = `for (let v_${name} of $.iter(${e.c})) ${this.body()}`;
                this.pop();
                return out;
            }
            this.p = start;
        }
        let init = "";
        if (!this.is(";")) {
            if (this.isDecl())
                init = this.localDecl();
            else {
                const parts = [this.expr().c];
                while (this.eat(","))
                    parts.push(this.expr().c);
                init = parts.join(", ");
            }
        }
        this.expect(";");
        let cond = "";
        if (!this.is(";")) {
            const t = this.tok, e = this.expr();
            if (e.assign)
                this.err("A single = stores a value. To compare two values use ==", undefined, t);
            if (known(e.t) && e.t !== "boolean")
                this.err(`The middle part of a for loop has to be true or false, but this is a ${e.t}.`, undefined, t);
            cond = e.c;
        }
        this.expect(";");
        let upd = "";
        if (!this.is(")")) {
            const parts = [this.expr().c];
            while (this.eat(","))
                parts.push(this.expr().c);
            upd = parts.join(", ");
        }
        this.expect(")", 'a closing ")"');
        out = `for (${init}; ${cond}; ${upd}) ${this.body()}`;
        this.pop();
        return out;
    }
    switchStmt() {
        this.p++;
        this.expect("(");
        const v = this.expr();
        this.expect(")");
        this.expect("{");
        this.push();
        const out = [];
        this.loopDepth++;
        while (!this.is("}")) {
            if (this.tok.t === "eof")
                this.expect("}");
            if (this.eat("case")) {
                const en = this.enums[v.t];
                const e = en && this.tok.t === "id" && this.is(":", 1) ? { c: JSON.stringify(this.toks[this.p++].v) } : this.expr();
                this.expect(":");
                out.push(`case ${e.c}:`);
            }
            else if (this.eat("default")) {
                this.expect(":");
                out.push("default:");
            }
            else
                out.push(this.stmt());
        }
        this.loopDepth--;
        this.p++;
        this.pop();
        return `switch (${v.c}) {\n${out.join("\n")}\n}`;
    }
    tryStmt() {
        this.p++;
        const body = this.block();
        while (this.eat("catch")) {
            this.expect("(");
            while (!this.is(")") && this.tok.t !== "eof")
                this.p++;
            this.expect(")");
            this.skipBlock();
        }
        let fin = "";
        if (this.eat("finally"))
            fin = this.block();
        return `${body}\n${fin}`;
    }
    // ---------- expressions
    expr() {
        const t = this.tok;
        const lhs = this.ternary();
        const op = this.tok.t === "op" ? this.tok.v : "";
        if (op === "=" || ["+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>=", ">>>="].includes(op)) {
            if (!lhs.lv)
                this.err("You can only store a value in a variable.", undefined, t);
            this.p++;
            const rt = this.tok;
            if (op === "=") {
                const r = this.is("{") ? { c: this.arrayInit(lhs.t), t: lhs.t } : this.expr();
                const c = this.coerce(r, lhs.t, rt);
                return { c: `(${lhs.lv} = ${c})`, t: lhs.t, stmt: true, assign: true };
            }
            const r = this.expr();
            const b = this.binary(op.slice(0, -1), lhs, r, rt);
            const c = lhs.t === "int" ? `$.toInt(${b.c})` : lhs.t === "long" ? `$.toLong(${b.c})` : b.c; // compound assignment casts for you
            return { c: `(${lhs.lv} = ${c})`, t: lhs.t, stmt: true, assign: true };
        }
        return lhs;
    }
    ternary() {
        const c = this.bin(1);
        if (!this.is("?"))
            return c;
        this.p++;
        const a = this.expr();
        this.expect(":", 'the ":" of a ? : expression');
        const b = this.ternary();
        const t = a.t === b.t ? a.t : numeric(a.t) && numeric(b.t) ? promote(a.t, b.t) : "unknown";
        return { c: `(${c.c} ? ${a.c} : ${b.c})`, t };
    }
    prec(op) { return { "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, ">>>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 }[op] ?? 0; }
    bin(min) {
        let a = this.unary();
        for (;;) {
            if (this.tok.t !== "op")
                return a;
            const op = this.tok.v, p = this.prec(op);
            if (!p || p < min)
                return a;
            const t = this.tok;
            this.p++;
            const b = this.bin(p + 1);
            a = this.binary(op, a, b, t);
        }
    }
    strOf(e) { return e.t === "double" ? `$.ds(${e.c})` : `$.str(${e.c})`; }
    binary(op, a, b, at) {
        if (op === "+" && (a.t === "String" || b.t === "String"))
            return { c: `(${this.strOf(a)} + ${this.strOf(b)})`, t: "String" };
        if (op === "&&" || op === "||") {
            for (const e of [a, b])
                if (known(e.t) && e.t !== "boolean")
                    this.err(`${op} joins true/false values, but one side is a ${e.t}.`, undefined, at);
            return { c: `(${a.c} ${op} ${b.c})`, t: "boolean" };
        }
        if (op === "==" || op === "!=") {
            if (a.t === "String" && b.t === "String")
                this.err("Compare Strings with .equals(), not ==", `Use: a.equals(b)`, at);
            return { c: `(${a.c} ${op}= ${b.c})`, t: "boolean" };
        }
        if (["&", "|", "^"].includes(op) && a.t === "boolean")
            return { c: `!!(${a.c} ${op} ${b.c})`, t: "boolean" };
        for (const e of [a, b]) {
            if (e.t === "boolean")
                this.err(`You can't do ${op} with a true/false value.`, undefined, at);
            if (e.t === "String")
                this.err(`You can't do ${op} with text.`, undefined, at);
        }
        if (["<", ">", "<=", ">="].includes(op))
            return { c: `(${a.c} ${op} ${b.c})`, t: "boolean" };
        if (["<<", ">>", ">>>", "&", "|", "^"].includes(op))
            return { c: `((${a.c} ${op} ${b.c}) | 0)`, t: "int" };
        const t = promote(a.t, b.t);
        if (t === "int") {
            if (op === "+" || op === "-")
                return { c: `((${a.c} ${op} ${b.c}) | 0)`, t };
            if (op === "*")
                return { c: `Math.imul(${a.c}, ${b.c})`, t };
        }
        if (intLike(t)) {
            if (op === "/")
                return { c: `$.idiv(${a.c}, ${b.c})`, t };
            if (op === "%")
                return { c: `$.imod(${a.c}, ${b.c})`, t };
        }
        return { c: `(${a.c} ${op} ${b.c})`, t };
    }
    isCast() {
        if (!this.is("(") || this.at(1).t !== "id")
            return false;
        if (PRIMS[this.at(1).v] && !/^[A-Z]/.test(this.at(1).v) && this.is(")", 2))
            return true;
        const start = this.p;
        this.p++;
        const t = this.tryType();
        const close = this.is(")");
        const nx = this.at(1);
        this.p = start;
        return !!t && close && /^[A-Z]/.test(t) && !PRIMS[t] && (nx.t === "id" || nx.t === "str" || nx.t === "num" || nx.v === "(") && !this.local(this.at(1).v);
    }
    unary() {
        const t = this.tok;
        if (t.t === "op") {
            if (t.v === "!") {
                this.p++;
                const e = this.unary();
                if (known(e.t) && e.t !== "boolean")
                    this.err(`! flips true and false, but this is a ${e.t}.`, undefined, t);
                return { c: `(!${e.c})`, t: "boolean" };
            }
            if (t.v === "-") {
                this.p++;
                const e = this.unary();
                return { c: `(-${e.c})`, t: e.t === "char" ? "int" : e.t };
            }
            if (t.v === "+") {
                this.p++;
                return this.unary();
            }
            if (t.v === "~") {
                this.p++;
                const e = this.unary();
                return { c: `(~${e.c})`, t: "int" };
            }
            if (t.v === "++" || t.v === "--") {
                this.p++;
                const e = this.unary();
                if (!e.lv)
                    this.err(`${t.v} only works on a variable.`, undefined, t);
                return { c: `(${t.v}${e.lv})`, t: e.t, stmt: true };
            }
            if (this.isCast()) {
                this.p++;
                const name = this.tok.v;
                const ty = this.tryType();
                this.expect(")");
                const e = this.unary();
                if (PRIMS[name]) {
                    const pt = PRIMS[name];
                    return { c: pt === "int" ? `$.toInt(${e.c})` : pt === "long" ? `$.toLong(${e.c})` : e.c, t: pt };
                }
                return { c: e.c, t: ty };
            }
        }
        let e = this.postfix(this.primary());
        if (this.is("++") || this.is("--")) {
            const op = this.tok;
            if (!e.lv)
                this.err(`${op.v} only works on a variable.`, undefined, op);
            this.p++;
            e = { c: `(${e.lv}${op.v})`, t: e.t, stmt: true };
        }
        return e;
    }
    args() {
        this.expect("(");
        const out = [];
        if (!this.is(")")) {
            do {
                out.push(this.expr());
            } while (this.eat(","));
        }
        this.expect(")", 'a closing ")"');
        return out;
    }
    callOwn(name, t, recv) {
        const args = this.args();
        const matching = this.methods.filter((m) => m.name === name);
        const m = matching.find((x) => x.params.length === args.length);
        if (m) {
            args.forEach((a, i) => this.coerce(a, m.params[i].type, t));
            return { c: `(yield* s.m_${m.key}(${args.map((a) => a.c).join(", ")}))`, t: m.ret, stmt: true };
        }
        if (matching.length)
            this.err(`${name}() needs ${matching[0].params.length} input(s), but you gave it ${args.length}.`, undefined, t);
        const inh = INHERITED[name];
        if (inh) {
            const c = `$.${name}(${args.map((a) => a.c).join(", ")})`;
            return { c: inh.gen ? `(yield* ${c})` : c, t: inh.ret, stmt: true };
        }
        void recv;
        this.err(`I don't know a method called "${name}".`, this.suggest(name, [...this.methods.map((x) => x.name), ...Object.keys(INHERITED)]), t);
    }
    primary() {
        const t = this.tok;
        switch (t.t) {
            case "num":
                this.p++;
                return { c: t.v, t: t.numType };
            case "str":
                this.p++;
                return { c: JSON.stringify(t.v), t: "String" };
            case "char":
                this.p++;
                return { c: JSON.stringify(t.v), t: "char" };
            case "eof": this.err("The code ended in the middle of a line.", undefined, this.prev());
            // falls through
            case "op":
                if (this.is("(") && ((this.is(")", 1) && this.is("->", 2)) || (this.at(1).t === "id" && this.is(")", 2) && this.is("->", 3)) || (this.at(1).t === "id" && this.is("->", 2))))
                    this.err("Lambdas (the -> arrow) are not in the game yet.", "Write the steps out in a method, or in your loop.");
                if (this.eat("(")) {
                    const e = this.expr();
                    this.expect(")", 'a closing ")"');
                    return { c: `(${e.c})`, t: e.t, assign: e.assign };
                }
                this.err(`I didn't expect "${t.v}" here.`);
        }
        const name = t.v;
        if (name === "true" || name === "false") {
            this.p++;
            return { c: name, t: "boolean" };
        }
        if (name === "null") {
            this.p++;
            return { c: "null", t: "null" };
        }
        if (name === "new")
            return this.newExpr();
        if (name === "this") {
            this.p++;
            this.expect(".", 'a "." after this');
            const nt = this.tok;
            const n = this.ident();
            if (this.is("("))
                return this.callOwn(n, nt, true);
            return this.fieldRef(n, nt);
        }
        if (RESERVED.has(name))
            this.err(`"${name}" can't go here.`);
        this.p++;
        const st = this.statics[name];
        if (st && !this.local(name) && !this.fields.some((f) => f.name === name) && !this.methods.some((m) => m.name === name)) {
            let e = { c: `$.c.${st[0]}`, t: "static", cls: st[0] };
            for (let i = 1; i < st.length - 1; i++) e = { c: `${e.c}.${st[i]}`, t: "static", cls: `${e.cls}.${st[i]}` };
            return this.staticMember(e, st[st.length - 1], t);
        }
        if (this.is("("))
            return this.callOwn(name, t);
        const lt = this.local(name);
        if (lt)
            return { c: `v_${name}`, t: lt, lv: `v_${name}` };
        if (this.fields.some((f) => f.name === name))
            return this.fieldRef(name, t);
        if (GLOBALS[name])
            return { c: `$.${name}`, t: GLOBALS[name] };
        if (name === this.className && this.is(".")) {
            this.p++;
            const nt = this.tok;
            const n = this.ident();
            if (this.is("("))
                return this.callOwn(n, nt, true);
            return this.fieldRef(n, nt);
        }
        if (this.is(".") && this.is("class", 1)) {
            this.p += 2;
            return { c: JSON.stringify(name), t: "Class" };
        }
        if (this.enums[name]) {
            this.expect(".", 'a "." and one of the enum values');
            const vt = this.tok, vn = this.ident("an enum value");
            if (vn === "values" && this.is("(")) { this.args(); return { c: JSON.stringify(this.enums[name]), t: `${name}[]` }; }
            if (!this.enums[name].includes(vn)) this.err(`${name} has no value called "${vn}".`, this.suggest(vn, this.enums[name]), vt);
            return { c: JSON.stringify(vn), t: name };
        }
        if (STATICS.has(name) || name === "List")
            return { c: `$.c.${name}`, t: "static", cls: name };
        this.err(`I don't know what "${name}" is. Variables have to be declared before you use them.`, this.suggest(name, this.namesInScope()), t);
    }
    fieldRef(name, t) {
        const f = this.fields.find((x) => x.name === name);
        if (!f)
            this.err(`There's no field called "${name}".`, this.suggest(name, this.fields.map((x) => x.name)), t);
        return { c: `s.f_${name}`, t: f.type, lv: `s.f_${name}` };
    }
    newExpr() {
        const t = this.tok;
        this.p++;
        let name = this.ident("a class name");
        while (this.is(".")) {
            this.p++;
            name += "." + this.ident();
        }
        if (this.is("<")) {
            let d = 0;
            do {
                if (this.is("<"))
                    d++;
                if (this.is(">"))
                    d--;
                if (this.is(">>"))
                    d -= 2;
                this.p++;
            } while (d > 0);
        }
        if (this.is("[")) {
            this.p++;
            const base = PRIMS[name] ?? name;
            if (this.eat("]")) {
                let at = `${base}[]`;
                while (this.is("[") && this.is("]", 1)) {
                    this.p += 2;
                    at += "[]";
                }
                return { c: this.arrayInit(at), t: at };
            }
            const n = this.expr();
            this.expect("]");
            return { c: `$.array(${n.c}, ${this.defaultValue(base)})`, t: `${base}[]` };
        }
        if (!this.is("("))
            this.err("new needs ( ) after the class name.");
        const args = this.args();
        if (!NEWABLE.has(name))
            this.err(`The game can't create a new "${name}".`, this.suggest(name, NEWABLE), t);
        return { c: `$.make(${JSON.stringify(name)}, [${args.map((a) => a.c).join(", ")}])`, t: name === "ArrayList" ? "List<Object>" : name === "IMU.Parameters" ? "IMU.Parameters" : name, stmt: true };
    }
    staticMember(e, name, t) {
        const cls = e.cls;
        if (this.is("(")) {
            const args = this.args();
            const a = args.map((x) => x.c).join(", ");
            if (cls === "Math") {
                const c = `$.c.Math.${name}(${a})`;
                if (MATH_DOUBLE.has(name))
                    return { c, t: "double", stmt: true };
                if (MATH_SAME.has(name))
                    return { c, t: args.length === 1 ? args[0].t : args.reduce((p, x) => promote(p, x.t), "int"), stmt: true };
                if (name === "round")
                    return { c, t: args[0]?.t === "double" ? "long" : "int", stmt: true };
                this.err(`Math doesn't have a method called "${name}".`, this.suggest(name, [...MATH_DOUBLE, ...MATH_SAME, "round"]), t);
            }
            if (cls === "Range" && name === "clip")
                return { c: `$.c.Range.clip(${a})`, t: args[0]?.t ?? "double", stmt: true };
            if (cls === "String" && name === "format")
                return { c: `$.c.String.format(${a})`, t: "String", stmt: true };
            if (cls === "String" && name === "valueOf")
                return { c: this.strOf(args[0]), t: "String", stmt: true };
            if (BLOCKING.has(`${cls}.${name}`)) return { c: `(yield* $.c.${cls}.${name}(${a}))`, t: "void", stmt: true };
            return { c: `$.c.${cls}.${name}(${a})`, t: RET[name] ?? "unknown", stmt: true };
        }
        if (name === "class")
            return { c: JSON.stringify(cls), t: "Class" };
        if (cls === "Math" && (name === "PI" || name === "E"))
            return { c: `Math.${name}`, t: "double" };
        if (cls === "Integer" && (name === "MAX_VALUE" || name === "MIN_VALUE"))
            return { c: name === "MAX_VALUE" ? "2147483647" : "-2147483648", t: "int" };
        if (/^[A-Z]/.test(name) && this.is(".") && this.is("class", 1)) {
            this.p += 2;
            return { c: JSON.stringify(`${cls}.${name}`), t: "Class" };
        }
        return { c: `$.c.${cls}.${name}`, t: "static", cls: `${cls}.${name}` };
    }
    postfix(e) {
        for (;;) {
            if (this.is("[")) {
                const t = this.tok;
                if (known(e.t) && !e.t.endsWith("[]"))
                    this.err(`"[ ]" only works on arrays, and this is a ${e.t}.`, e.t.startsWith("List") ? "For a List use .get(i)" : undefined, t);
                this.p++;
                const i = this.expr();
                if (i.t === "double")
                    this.err("An array position has to be a whole number.", undefined, t);
                this.expect("]");
                const el = e.t.endsWith("[]") ? e.t.slice(0, -2) : "unknown";
                e = { c: `$.at(${e.c}, ${i.c})`, t: el, lv: `${e.c}[$.ix(${e.c}, ${i.c})]` };
                continue;
            }
            if (!this.is("."))
                return e;
            this.p++;
            const t = this.tok;
            const name = t.v;
            if (t.t !== "id")
                this.err('I expected a name after the ".".');
            if (name === "constructor" || name === "prototype" || name === "__proto__")
                this.err(`"${name}" isn't part of the FTC SDK.`, undefined, t);
            this.p++;
            if (e.t === "static" && e.cls) {
                const ne = this.staticMember(e, name, t);
                e = ne;
                continue;
            }
            if (this.is("(")) {
                const args = this.args();
                if (e.t === "String" && name === "length") {
                    e = { c: `${e.c}.length`, t: "int", stmt: true };
                    continue;
                }
                if (this.enums[e.t] && (name === "name" || name === "toString")) { e = { c: e.c, t: "String", stmt: true }; continue; }
                if (this.enums[e.t] && name === "ordinal") { e = { c: `${JSON.stringify(this.enums[e.t])}.indexOf(${e.c})`, t: "int", stmt: true }; continue; }
                if (name === "equals") {
                    e = { c: `$.eq(${e.c}, ${args[0]?.c})`, t: "boolean", stmt: true };
                    continue;
                }
                if (e.t === "String" && name === "contains") {
                    e = { c: `${e.c}.includes(${args[0]?.c})`, t: "boolean", stmt: true };
                    continue;
                }
                const argc = (e.t === "Telemetry" && name === "addData" && args.length === 2) ? [args[0].c, args[1].t === "double" ? `$.ds(${args[1].c})` : args[1].c] : args.map((a) => a.c);
                let ret = RET[name] ?? "unknown";
                if (name === "get")
                    ret = e.t === "HardwareMap" ? (/^"(\w+)"$/.exec(args[0]?.c ?? "")?.[1] ?? "unknown") : (/<(.+)>/.exec(e.t)?.[1] ?? "unknown");
                if (name === "get" && e.t.startsWith("List<Object"))
                    ret = "unknown";
                e = { c: `${e.c}.${name}(${argc.join(", ")})`, t: ret, stmt: true };
                continue;
            }
            if (name === "length" && (e.t.endsWith("[]") || !known(e.t))) {
                e = { c: `${e.c}.length`, t: "int" };
                continue;
            }
            if (e.t === "Gamepad" && !FIELD_T[name] && !GAMEPAD_BOOL.has(name))
                this.err(`A gamepad doesn't have "${name}".`, this.suggest(name, [...GAMEPAD_BOOL, "left_stick_x", "left_stick_y", "right_stick_x", "right_stick_y", "left_trigger", "right_trigger"]), t);
            const ft = GAMEPAD_BOOL.has(name) && e.t === "Gamepad" ? "boolean" : FIELD_T[name] ?? "unknown";
            if (e.t === "HardwareMap") {
                e = { c: `${e.c}.${name}`, t: "HardwareMapGroup" };
                continue;
            }
            e = { c: `${e.c}.${name}`, t: ft, lv: `${e.c}.${name}` };
        }
    }
}
export function compile(src) { return new Compiler(src).compile(); }
