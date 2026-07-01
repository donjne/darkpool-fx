import { ethers } from "hardhat";
import * as dotenv from "dotenv";
dotenv.config();

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log("Deploying from:", deployer.address);

    const cUSDT = process.env.CUSDT_ADDRESS;
    if (!cUSDT) throw new Error("CUSDT_ADDRESS not set in .env");

    const Factory = await ethers.getContractFactory("DarkPool");
    const darkPool = await Factory.deploy(cUSDT);
    await darkPool.waitForDeployment();

    const addr = await darkPool.getAddress();
    console.log("DarkPool deployed to:", addr);
    console.log("cUSDT:", cUSDT);
    console.log("\nNext steps:");
    console.log("  1. Set DARKPOOL_ADDRESS=" + addr + " in .env");
    console.log("  2. Verify: npx hardhat verify --network sepolia", addr, cUSDT);
    console.log("  3. Each LP must call cUSDT.setOperator(" + addr + ", <expiry>) before registering");
}

main().catch((e) => { console.error(e); process.exit(1); });
