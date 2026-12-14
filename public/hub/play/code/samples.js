// Sample OpModes for the code panel. Each one is written with the names from "My robot", so it runs as it is.
// Field numbers assume the robot starts where Free drive puts it: Pedro (112, 11.5, 90 deg), Road Runner (40, -60.5, 90 deg).
const q = (s) => JSON.stringify(s);
const WHEELS = [['fl', 'frontLeft'], ['fr', 'frontRight'], ['bl', 'backLeft'], ['br', 'backRight']];

const driveFields = '    DcMotor frontLeft, frontRight, backLeft, backRight;';
const driveSetup = (c, pad = '        ') => [
  ...WHEELS.map(([k, v]) => `${pad}${v} = hardwareMap.get(DcMotor.class, ${q(c.drive[k])});`),
  `${pad}// A motor that is mounted the other way round has to run in reverse to roll its wheel forward.`,
  ...WHEELS.filter(([k]) => c.mirror[k]).map(([, v]) => `${pad}${v}.setDirection(DcMotor.Direction.REVERSE);`),
].join('\n');
const feedFields = (c) => (c.feeder.kind === 'servo' ? '    Servo feeder;' : '    CRServo leftFeeder, rightFeeder;');
const feedSetup = (c, pad = '        ') => (c.feeder.kind === 'servo'
  ? `${pad}feeder = hardwareMap.get(Servo.class, ${q(c.feeder.names[0])});`
  : `${pad}leftFeeder = hardwareMap.get(CRServo.class, ${q(c.feeder.names[0])});\n${pad}rightFeeder = hardwareMap.get(CRServo.class, ${q(c.feeder.names[1])});\n${pad}// The feeder wheels face each other, so the left one runs reversed (as in goBILDA's StarterBot code).\n${pad}leftFeeder.setDirection(DcMotorSimple.Direction.REVERSE);`);
const feedMethod = (c) => (c.feeder.kind === 'servo'
  ? `    // Flick the feeder servo out and back: one ball goes into the launcher.
    void feedOne() {
        feeder.setPosition(1);
        sleep(250);
        feeder.setPosition(0);
        sleep(250);
    }`
  : `    // Run both feeder servos for a moment: one ball goes into the launcher.
    void feedOne() {
        leftFeeder.setPower(1);
        rightFeeder.setPower(1);
        sleep(300);
        leftFeeder.setPower(0);
        rightFeeder.setPower(0);
        sleep(300);
    }`);
const feedHeld = (c, on, pad) => (c.feeder.kind === 'servo'
  ? `${pad}feeder.setPosition(${on} ? 1 : 0);`
  : `${pad}leftFeeder.setPower(${on} ? 1 : 0);\n${pad}rightFeeder.setPower(${on} ? 1 : 0);`);
const feedImport = (c) => (c.feeder.kind === 'servo' ? 'import com.qualcomm.robotcore.hardware.Servo;' : 'import com.qualcomm.robotcore.hardware.CRServo;');
const SDK = `import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;`;

export const SAMPLES = [
  {
    id: 'teleop', lib: 'sdk', kind: 'teleop', title: 'TeleOp: drive and launch',
    about: 'Left stick drives and slides, right stick turns. The launcher spins all the time (hold B to stop it) and A feeds a ball. Park with your back to the open end of the red HIVE and try it.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
${SDK}
${feedImport(c)}

@TeleOp(name = "Drive and launch")
public class DriveAndLaunch extends LinearOpMode {
${driveFields}
    DcMotorEx launcher;
    DcMotor intake;
${feedFields(c)}

    // How fast the launcher wheel spins, in encoder ticks per second (28 ticks for each turn).
    // Change this number and see where the ball lands.
    double launchSpeed = 1070;

    @Override
    public void runOpMode() {
${driveSetup(c)}
        launcher = hardwareMap.get(DcMotorEx.class, ${q(c.launcher)});
        intake = hardwareMap.get(DcMotor.class, ${q(c.intake)});
${feedSetup(c)}

        telemetry.addLine("Ready. Press Start.");
        telemetry.update();
        waitForStart();

        while (opModeIsActive()) {
            // Pushing a stick away from you gives a negative number, so flip it.
            double forward = -gamepad1.left_stick_y;
            double strafe = gamepad1.left_stick_x;
            double turn = gamepad1.right_stick_x;

            // The mecanum mix: every wheel gets a share of each move.
            double fl = forward + strafe + turn;
            double fr = forward - strafe - turn;
            double bl = forward - strafe + turn;
            double br = forward + strafe - turn;
            // If any wheel is asked for more than full power, shrink them all the same way.
            double max = Math.max(1.0, Math.max(Math.max(Math.abs(fl), Math.abs(fr)), Math.max(Math.abs(bl), Math.abs(br))));
            frontLeft.setPower(fl / max);
            frontRight.setPower(fr / max);
            backLeft.setPower(bl / max);
            backRight.setPower(br / max);

            intake.setPower(gamepad1.left_bumper ? 0 : 1);
            launcher.setVelocity(gamepad1.b ? 0 : launchSpeed);
${feedHeld(c, 'gamepad1.a', '            ')}

            telemetry.addData("Launcher", "%.0f of %.0f ticks per second", launcher.getVelocity(), launchSpeed);
            telemetry.addData("Wheels", "%.2f  %.2f  %.2f  %.2f", fl / max, fr / max, bl / max, br / max);
            telemetry.update();
        }
    }
}
`,
  },
  {
    id: 'auto', lib: 'sdk', kind: 'auto', title: 'Autonomous: encoders and the gyro',
    about: 'Turns with the IMU, drives a set distance by counting wheel turns, points the launcher at the red HIVE and launches three.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
${SDK}
import com.qualcomm.robotcore.hardware.IMU;
${feedImport(c)}
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

@Autonomous(name = "Encoder auto")
public class EncoderAuto extends LinearOpMode {
${driveFields}
    DcMotorEx launcher;
${feedFields(c)}
    IMU imu;

    // 537.7 encoder ticks for one turn of a 312 rpm goBILDA motor, and a 104 mm wheel.
    final double TICKS_PER_INCH = 537.7 / (104 / 25.4 * Math.PI);

    @Override
    public void runOpMode() {
${driveSetup(c)}
        launcher = hardwareMap.get(DcMotorEx.class, ${q(c.launcher)});
${feedSetup(c)}
        imu = hardwareMap.get(IMU.class, ${q(c.imu)});
        imu.resetYaw();

        waitForStart();

        launcher.setVelocity(1070);   // start spinning early, it takes a moment
        driveInches(5.5, 0.6);        // come off the wall first, so the corners have room to turn
        turnTo(-51);                  // angles count from where the robot started; right is negative
        driveInches(9.3, 0.6);
        turnTo(-135);                 // the launcher throws over the back, so the back points at the HIVE
        for (int i = 0; i < 3 && opModeIsActive(); i++) {
            feedOne();
        }
        launcher.setVelocity(0);
    }

    // Drive straight for a distance by counting encoder ticks.
    void driveInches(double inches, double power) {
        int ticks = (int) Math.round(inches * TICKS_PER_INCH);
        setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        frontLeft.setTargetPosition(ticks);
        frontRight.setTargetPosition(ticks);
        backLeft.setTargetPosition(ticks);
        backRight.setTargetPosition(ticks);
        setMode(DcMotor.RunMode.RUN_TO_POSITION);
        setPowers(power, power);
        while (opModeIsActive() && frontLeft.isBusy()) {
            telemetry.addData("Ticks", "%d of %d", frontLeft.getCurrentPosition(), ticks);
            telemetry.update();
        }
        setPowers(0, 0);
        setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
    }

    // Turn until the gyro reads the angle we want. Left is positive.
    void turnTo(double degrees) {
        while (opModeIsActive()) {
            double yaw = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES);
            double error = degrees - yaw;
            while (error > 180) error -= 360;
            while (error < -180) error += 360;
            if (Math.abs(error) < 1.5) break;
            double power = Math.max(-0.5, Math.min(0.5, error * 0.02));
            setPowers(-power, power);
            telemetry.addData("Heading", "%.1f, aiming for %.1f", yaw, degrees);
            telemetry.update();
        }
        setPowers(0, 0);
    }

    void setPowers(double left, double right) {
        frontLeft.setPower(left);
        backLeft.setPower(left);
        frontRight.setPower(right);
        backRight.setPower(right);
    }

    void setMode(DcMotor.RunMode mode) {
        frontLeft.setMode(mode);
        frontRight.setMode(mode);
        backLeft.setMode(mode);
        backRight.setMode(mode);
    }

${feedMethod(c)}
}
`,
  },
  {
    id: 'field', lib: 'sdk', kind: 'teleop', title: 'TeleOp: field-centric drive',
    about: 'Up on the stick always means away from you, whichever way the robot faces. Uses the IMU. Y resets the heading.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

@TeleOp(name = "Field centric")
public class FieldCentric extends OpMode {
${driveFields}
    IMU imu;

    @Override
    public void init() {
${driveSetup(c)}
        imu = hardwareMap.get(IMU.class, ${q(c.imu)});
        imu.resetYaw();
    }

    @Override
    public void loop() {
        double forward = -gamepad1.left_stick_y;
        double strafe = gamepad1.left_stick_x;
        double turn = gamepad1.right_stick_x;
        if (gamepad1.y) {
            imu.resetYaw();
        }

        // Rotate the stick by the robot's heading, so the stick talks about the field, not the robot.
        double heading = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.RADIANS);
        double rotX = strafe * Math.cos(-heading) - forward * Math.sin(-heading);
        double rotY = strafe * Math.sin(-heading) + forward * Math.cos(-heading);

        double max = Math.max(1.0, Math.abs(rotY) + Math.abs(rotX) + Math.abs(turn));
        frontLeft.setPower((rotY + rotX + turn) / max);
        frontRight.setPower((rotY - rotX - turn) / max);
        backLeft.setPower((rotY - rotX + turn) / max);
        backRight.setPower((rotY + rotX - turn) / max);

        telemetry.addData("Heading", "%.1f degrees", Math.toDegrees(heading));
    }
}
`,
  },
  {
    id: 'tag', lib: 'sdk', kind: 'teleop', title: 'TeleOp: aim with an AprilTag',
    about: 'Hold the left trigger and the robot turns its launcher toward the HIVE tag the camera sees.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
${SDK}
${feedImport(c)}
import org.firstinspires.ftc.robotcore.external.hardware.camera.WebcamName;
import org.firstinspires.ftc.vision.VisionPortal;
import org.firstinspires.ftc.vision.apriltag.AprilTagDetection;
import org.firstinspires.ftc.vision.apriltag.AprilTagProcessor;
import java.util.List;

@TeleOp(name = "AprilTag aim")
public class AprilTagAim extends LinearOpMode {
${driveFields}
    DcMotorEx launcher;
${feedFields(c)}
    AprilTagProcessor aprilTag;
    VisionPortal portal;

    @Override
    public void runOpMode() {
${driveSetup(c)}
        launcher = hardwareMap.get(DcMotorEx.class, ${q(c.launcher)});
${feedSetup(c)}
        aprilTag = AprilTagProcessor.easyCreateWithDefaults();
        portal = VisionPortal.easyCreateWithDefaults(hardwareMap.get(WebcamName.class, ${q(c.webcam)}), aprilTag);

        waitForStart();

        while (opModeIsActive()) {
            double forward = -gamepad1.left_stick_y;
            double strafe = gamepad1.left_stick_x;
            double turn = gamepad1.right_stick_x;
            double speed = 0;

            // The camera looks the way the launcher throws. Bearing is how far left of centre the tag is.
            List<AprilTagDetection> tags = aprilTag.getDetections();
            if (tags.size() > 0) {
                AprilTagDetection tag = tags.get(0);
                telemetry.addData("Tag", "%d is %.0f inches away, %.1f degrees off", tag.id, tag.ftcPose.range, tag.ftcPose.bearing);
                // Farther away needs a faster wheel. These two numbers are for you to tune.
                speed = 620 + tag.ftcPose.range * 7.0;
                if (gamepad1.left_trigger > 0.5) {
                    turn = -tag.ftcPose.bearing * 0.03;
                }
            } else {
                telemetry.addLine("No tag in view. Point the back of the robot at the HIVE.");
            }

            double max = Math.max(1.0, Math.abs(forward) + Math.abs(strafe) + Math.abs(turn));
            frontLeft.setPower((forward + strafe + turn) / max);
            frontRight.setPower((forward - strafe - turn) / max);
            backLeft.setPower((forward - strafe + turn) / max);
            backRight.setPower((forward + strafe - turn) / max);

            launcher.setVelocity(gamepad1.right_bumper ? speed : 0);
${feedHeld(c, 'gamepad1.a', '            ')}
            telemetry.addData("Launcher", "%.0f of %.0f", launcher.getVelocity(), speed);
            telemetry.update();
        }
        portal.close();
    }
}
`,
  },
  {
    id: 'pedro-auto', lib: 'pedro', kind: 'auto', title: 'Pedro Pathing: autonomous with paths',
    about: 'A state machine: follow a line to the launch spot, launch, then follow a curve to park in the LOADING ZONE. Poses are in Pedro inches from the bottom left corner.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.pedropathing.follower.Follower;
import com.pedropathing.geometry.BezierCurve;
import com.pedropathing.geometry.BezierLine;
import com.pedropathing.geometry.Pose;
import com.pedropathing.paths.PathChain;
import com.pedropathing.util.Timer;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.hardware.DcMotorEx;
${feedImport(c)}
import org.firstinspires.ftc.teamcode.pedroPathing.Constants;

@Autonomous(name = "Pedro auto")
public class PedroAuto extends OpMode {
    Follower follower;
    Timer pathTimer;
    int pathState = 0;
    DcMotorEx launcher;
${feedFields(c)}

    // x, y in inches from the bottom left corner of the field, heading in radians (90 degrees faces away from you).
    Pose startPose = new Pose(112, 11.5, Math.toRadians(90));
    // At the launch spot the back of the robot points at the open end of the red HIVE.
    Pose launchPose = new Pose(120, 24, Math.toRadians(315));
    Pose parkPose = new Pose(50, 16, Math.toRadians(180));   // in our LOADING ZONE
    PathChain toLaunch, toPark;

    void buildPaths() {
        toLaunch = follower.pathBuilder()
                .addPath(new BezierLine(startPose, launchPose))
                .setLinearHeadingInterpolation(startPose.getHeading(), launchPose.getHeading())
                .build();
        toPark = follower.pathBuilder()
                .addPath(new BezierCurve(launchPose, new Pose(86, 12), parkPose))
                .setLinearHeadingInterpolation(launchPose.getHeading(), parkPose.getHeading())
                .build();
    }

    void setPathState(int state) {
        pathState = state;
        pathTimer.resetTimer();
    }

    @Override
    public void init() {
        follower = Constants.createFollower(hardwareMap);
        follower.setStartingPose(startPose);
        pathTimer = new Timer();
        launcher = hardwareMap.get(DcMotorEx.class, ${q(c.launcher)});
${feedSetup(c)}
        buildPaths();
    }

    @Override
    public void start() {
        setPathState(0);
    }

    @Override
    public void loop() {
        follower.update();

        switch (pathState) {
            case 0:
                launcher.setVelocity(1070);
                follower.followPath(toLaunch, true);
                setPathState(1);
                break;
            case 1:
                // Wait until the robot is there, then feed for two seconds.
                if (!follower.isBusy()) {
${feedHeld(c, 'true', '                    ')}
                    setPathState(2);
                }
                break;
            case 2:
                if (pathTimer.getElapsedTimeSeconds() > 2.0) {
${feedHeld(c, 'false', '                    ')}
                    launcher.setVelocity(0);
                    follower.followPath(toPark, true);
                    setPathState(3);
                }
                break;
            case 3:
                if (!follower.isBusy()) {
                    setPathState(-1);
                }
                break;
        }

        telemetry.addData("State", pathState);
        telemetry.addData("x", "%.1f", follower.getPose().getX());
        telemetry.addData("y", "%.1f", follower.getPose().getY());
        telemetry.addData("heading", "%.1f", Math.toDegrees(follower.getPose().getHeading()));
    }
}
`,
  },
  {
    id: 'pedro-teleop', lib: 'pedro', kind: 'teleop', title: 'Pedro Pathing: TeleOp',
    about: 'Drives through the follower, so the code always knows where the robot is. A drives back to the launch spot.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.pedropathing.follower.Follower;
import com.pedropathing.geometry.BezierLine;
import com.pedropathing.geometry.Pose;
import com.qualcomm.robotcore.eventloop.opmode.OpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import org.firstinspires.ftc.teamcode.pedroPathing.Constants;

@TeleOp(name = "Pedro TeleOp")
public class PedroTeleOp extends OpMode {
    Follower follower;
    Pose startPose = new Pose(112, 11.5, Math.toRadians(90));
    Pose launchPose = new Pose(120, 24, Math.toRadians(315));
    boolean automated = false;

    @Override
    public void init() {
        follower = Constants.createFollower(hardwareMap);
        follower.setStartingPose(startPose);
    }

    @Override
    public void start() {
        follower.startTeleopDrive();
    }

    @Override
    public void loop() {
        follower.update();

        if (!automated) {
            // forward, strafe left, turn left, robot centric
            follower.setTeleOpDrive(-gamepad1.left_stick_y, -gamepad1.left_stick_x, -gamepad1.right_stick_x, true);
        }
        // A: drive to the launch spot from wherever the robot is.
        if (gamepad1.aWasPressed()) {
            follower.followPath(follower.pathBuilder()
                    .addPath(new BezierLine(follower.getPose(), launchPose))
                    .setLinearHeadingInterpolation(follower.getHeading(), launchPose.getHeading())
                    .build());
            automated = true;
        }
        // B, or arriving, hands the sticks back.
        if (automated && (gamepad1.bWasPressed() || !follower.isBusy())) {
            follower.startTeleopDrive();
            automated = false;
        }

        telemetry.addData("Pose", follower.getPose());
        telemetry.addData("Driving itself", automated);
    }
}
`,
  },
  {
    id: 'rr-auto', lib: 'rr', kind: 'auto', title: 'Road Runner: autonomous with actions',
    about: 'Two trajectories built with actionBuilder and run with Actions.runBlocking: to the launch spot, then a spline to park. The field centre is (0, 0).',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.acmerobotics.roadrunner.Action;
import com.acmerobotics.roadrunner.Pose2d;
import com.acmerobotics.roadrunner.Vector2d;
import com.acmerobotics.roadrunner.ftc.Actions;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotorEx;
${feedImport(c)}

@Autonomous(name = "Road Runner auto")
public class RoadRunnerAuto extends LinearOpMode {
    DcMotorEx launcher;
${feedFields(c)}

    @Override
    public void runOpMode() {
        // x, y in inches from the middle of the field, heading in radians (90 degrees faces away from you).
        Pose2d startPose = new Pose2d(40, -60.5, Math.toRadians(90));
        MecanumDrive drive = new MecanumDrive(hardwareMap, startPose);
        launcher = hardwareMap.get(DcMotorEx.class, ${q(c.launcher)});
${feedSetup(c)}

        // At the launch spot the back of the robot points at the open end of the red HIVE.
        Pose2d launchPose = new Pose2d(48, -48, Math.toRadians(-45));
        Action toLaunch = drive.actionBuilder(startPose)
                .strafeToLinearHeading(new Vector2d(48, -48), Math.toRadians(-45))
                .build();
        // Then a curve into our LOADING ZONE to park.
        Action toPark = drive.actionBuilder(launchPose)
                .setTangent(Math.toRadians(200))
                .splineToLinearHeading(new Pose2d(-22, -56, Math.toRadians(180)), Math.toRadians(180))
                .waitSeconds(0.5)
                .build();

        waitForStart();

        launcher.setVelocity(1070);
        Actions.runBlocking(toLaunch);
        for (int i = 0; i < 3 && opModeIsActive(); i++) {
            feedOne();
        }
        launcher.setVelocity(0);
        Actions.runBlocking(toPark);

        telemetry.addData("Ended at", drive.localizer.getPose());
        telemetry.update();
        sleep(2000);
    }

${feedMethod(c)}
}
`,
  },
  {
    id: 'ftclib', lib: 'ftclib', kind: 'teleop', title: 'FTCLib: mecanum TeleOp',
    about: 'GamepadEx and the MecanumDrive drivebase. Hold the left bumper to go slow.',
    code: (c) => `package org.firstinspires.ftc.teamcode;

import com.arcrobotics.ftclib.drivebase.MecanumDrive;
import com.arcrobotics.ftclib.gamepad.GamepadEx;
import com.arcrobotics.ftclib.gamepad.GamepadKeys;
import com.arcrobotics.ftclib.hardware.motors.Motor;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;

@TeleOp(name = "FTCLib drive")
public class FtcLibDrive extends LinearOpMode {
    @Override
    public void runOpMode() {
        Motor frontLeft = new Motor(hardwareMap, ${q(c.drive.fl)});
        Motor frontRight = new Motor(hardwareMap, ${q(c.drive.fr)});
        Motor backLeft = new Motor(hardwareMap, ${q(c.drive.bl)});
        Motor backRight = new Motor(hardwareMap, ${q(c.drive.br)});
        MecanumDrive drive = new MecanumDrive(frontLeft, frontRight, backLeft, backRight);
        GamepadEx driver = new GamepadEx(gamepad1);

        waitForStart();

        while (opModeIsActive()) {
            driver.readButtons();
            drive.setMaxSpeed(driver.getButton(GamepadKeys.Button.LEFT_BUMPER) ? 0.4 : 1.0);
            // strafe, forward, turn
            drive.driveRobotCentric(driver.getLeftX(), driver.getLeftY(), driver.getRightX());

            telemetry.addData("Left stick", "%.2f, %.2f", driver.getLeftX(), driver.getLeftY());
            telemetry.update();
        }
    }
}
`,
  },
  {
    id: 'odo', lib: 'sdk', kind: 'teleop', odo: true, title: 'Odometry: where am I?',
    about: 'Drive around and watch the odometry computer count inches and degrees from where you started.',
    code: (c) => (c.odo.kind === 'otos' ? `package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.sparkfun.SparkFunOTOS;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

@TeleOp(name = "OTOS position")
public class OtosPosition extends LinearOpMode {
${driveFields}
    SparkFunOTOS otos;

    @Override
    public void runOpMode() {
${driveSetup(c)}
        otos = hardwareMap.get(SparkFunOTOS.class, ${q(c.odo.name)});
        otos.setLinearUnit(DistanceUnit.INCH);
        otos.setAngularUnit(AngleUnit.DEGREES);
        otos.calibrateImu();
        otos.resetTracking();

        waitForStart();

        while (opModeIsActive()) {
            drive(-gamepad1.left_stick_y, gamepad1.left_stick_x, gamepad1.right_stick_x);
            SparkFunOTOS.Pose2D pos = otos.getPosition();
            telemetry.addData("x", "%.1f in", pos.x);
            telemetry.addData("y", "%.1f in", pos.y);
            telemetry.addData("heading", "%.1f deg", pos.h);
            telemetry.update();
        }
    }
` : `package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.DcMotor;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;
import org.firstinspires.ftc.robotcore.external.navigation.Pose2D;

@TeleOp(name = "Pinpoint position")
public class PinpointPosition extends LinearOpMode {
${driveFields}
    GoBildaPinpointDriver pinpoint;

    @Override
    public void runOpMode() {
${driveSetup(c)}
        pinpoint = hardwareMap.get(GoBildaPinpointDriver.class, ${q(c.odo.name)});
        pinpoint.setEncoderResolution(GoBildaPinpointDriver.GoBildaOdometryPods.goBILDA_4_BAR_POD);
        pinpoint.resetPosAndIMU();

        waitForStart();

        while (opModeIsActive()) {
            drive(-gamepad1.left_stick_y, gamepad1.left_stick_x, gamepad1.right_stick_x);
            pinpoint.update();
            Pose2D pos = pinpoint.getPosition();
            telemetry.addData("x", "%.1f in", pos.getX(DistanceUnit.INCH));
            telemetry.addData("y", "%.1f in", pos.getY(DistanceUnit.INCH));
            telemetry.addData("heading", "%.1f deg", pos.getHeading(AngleUnit.DEGREES));
            telemetry.update();
        }
    }
`) + `
    void drive(double forward, double strafe, double turn) {
        double max = Math.max(1.0, Math.abs(forward) + Math.abs(strafe) + Math.abs(turn));
        frontLeft.setPower((forward + strafe + turn) / max);
        frontRight.setPower((forward - strafe - turn) / max);
        backLeft.setPower((forward - strafe + turn) / max);
        backRight.setPower((forward + strafe - turn) / max);
    }
}
`,
  },
];
export const sample = (id) => SAMPLES.find((s) => s.id === id) || SAMPLES[0];
/** The samples that fit a setup: the plain SDK ones, the chosen library's, and odometry when there is a computer. */
export const samplesFor = (c) => SAMPLES.filter((s) => (s.lib === 'sdk' || s.lib === c.lib) && (!s.odo || c.odo.kind !== 'none'));
